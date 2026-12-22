import { isBlank } from "@blazetrails/activesupport";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Devise } from "../../../namespaces.js";
import { DeviseController } from "../devise-controller.js";

type Block = (...args: unknown[]) => unknown;
type Resource = {
  errors: { isEmpty(): boolean; clear(): void };
  reset_password_token: unknown;
  unlockAccessBang(): Promise<unknown>;
  isUnlockStrategyEnabled(strategy: string): boolean;
  isActiveForAuthentication(): unknown;
  afterDatabaseAuthentication(): unknown;
};
type ResourceClass = (new () => Resource) & {
  sendResetPasswordInstructions(attributes: unknown): Promise<Resource>;
  resetPasswordByToken(attributes: unknown): Promise<Resource>;
  signInAfterResetPassword: boolean;
};

export class PasswordsController extends DeviseController {
  static {
    this.prependBeforeAction(":requireNoAuthentication");
    this.appendBeforeAction(":assertResetTokenPassed", { only: "edit" });
  }

  new(): void {
    this.setResource(new (this.resourceClass() as ResourceClass)());
  }

  async create(block?: Block): Promise<void> {
    this.setResource(
      await (this.resourceClass() as ResourceClass).sendResetPasswordInstructions(
        this.resourceParams(),
      ),
    );
    if (block) await rbProcCall(block, this.resource());

    if (await this.isSuccessfullySent(this.resource() as Resource)) {
      await this.respondWith(
        {},
        { location: this.afterSendingResetPasswordInstructionsPathFor(this.resourceName()) },
      );
    } else {
      await this.respondWith(this.resource());
    }
  }

  edit(): void {
    this.setResource(new (this.resourceClass() as ResourceClass)());
    this.setMinimumPasswordLength();
    (this.resource() as Resource).reset_password_token = this.params.get("reset_password_token");
  }

  async update(block?: Block): Promise<void> {
    this.setResource(
      await (this.resourceClass() as ResourceClass).resetPasswordByToken(this.resourceParams()),
    );
    if (block) await rbProcCall(block, this.resource());
    const resource = this.resource() as Resource;

    if (resource.errors.isEmpty()) {
      if (this.isUnlockable(resource)) await resource.unlockAccessBang();
      if (this.isSignInAfterResetPassword()) {
        const flashMessage = (await resource.isActiveForAuthentication())
          ? "updated"
          : "updated_not_active";
        await this.setFlashMessageBang("notice", flashMessage);
        await resource.afterDatabaseAuthentication();
        await this.signIn(this.resourceName(), resource);
      } else {
        await this.setFlashMessageBang("notice", "updated_not_active");
      }
      await this.respondWith(resource, {
        location: await this.afterResettingPasswordPathFor(resource),
      });
    } else {
      this.setMinimumPasswordLength();
      await this.respondWith(resource);
    }
  }

  /** @internal */
  protected async afterResettingPasswordPathFor(resource: unknown): Promise<unknown> {
    return this.isSignInAfterResetPassword()
      ? await this.afterSignInPathFor(resource)
      : this.newSessionPath(this.resourceName());
  }

  /** @internal */
  protected afterSendingResetPasswordInstructionsPathFor(resourceName: string): unknown {
    if (this.isNavigationalFormat()) return this.newSessionPath(resourceName);
    return null;
  }

  /** @internal */
  protected async assertResetTokenPassed(): Promise<void> {
    if (isBlank(this.params.get("reset_password_token"))) {
      await this.setFlashMessage("alert", "no_token");
      await this.redirectTo(this.newSessionPath(this.resourceName()));
    }
  }

  /** @internal */
  protected isSignInAfterResetPassword(): boolean {
    return (this.resourceClass() as ResourceClass).signInAfterResetPassword;
  }

  /** @internal */
  protected isUnlockable(resource: Resource): boolean {
    return (
      rbObjRespondTo(resource, "unlockAccessBang") &&
      rbObjRespondTo(resource, "isUnlockStrategyEnabled") &&
      resource.isUnlockStrategyEnabled("email")
    );
  }

  /** @internal */
  protected override translationScope(): string {
    return "devise.passwords";
  }
}

constSet(Devise, "PasswordsController", PasswordsController);
