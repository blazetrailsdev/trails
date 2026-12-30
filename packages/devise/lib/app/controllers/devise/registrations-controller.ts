import { block as rbBlock, hashAref } from "@blazetrails/ruby-compat/hash";
import { camelize, isBlank } from "@blazetrails/activesupport";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import { rbFSend, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Devise } from "../../../namespaces.js";
import { DeviseController } from "../devise-controller.js";

type Block = (...args: unknown[]) => unknown;
type Resource = {
  save(): Promise<unknown>;
  destroy(): Promise<unknown>;
  isPersisted(): boolean;
  isActiveForAuthentication(): unknown;
  inactiveMessage(): string | Promise<string>;
  updateWithPassword(params: unknown): Promise<unknown>;
  isPendingReconfirmation(): boolean;
  toKey(): unknown;
  unconfirmed_email: unknown;
};
type ResourceClass = {
  newWithSession(hash: unknown, session: unknown): Resource | Promise<Resource>;
  toAdapter(): { getBang(id: unknown): Promise<Resource> };
  signInAfterChangePassword: boolean;
};

export class RegistrationsController extends DeviseController {
  static {
    this.prependBeforeAction(":requireNoAuthentication", { only: ["new", "create", "cancel"] });
    this.prependBeforeAction(":authenticateScopeBang", { only: ["edit", "update", "destroy"] });
    this.prependBeforeAction(":setMinimumPasswordLength", { only: ["new", "edit"] });
  }

  async new(block?: Block): Promise<void> {
    await this.buildResource();
    if (block) await rbProcCall(block, this.resource());
    await this.respondWith(this.resource());
  }

  async create(block?: Block): Promise<void> {
    await this.buildResource(this.signUpParams());
    const resource = this.resource() as Resource;

    await resource.save();
    if (block) await rbProcCall(block, resource);
    if (resource.isPersisted()) {
      if (await resource.isActiveForAuthentication()) {
        await this.setFlashMessageBang("notice", "signed_up");
        await this.signUp(this.resourceName(), resource);
        await this.respondWith(resource, { location: await this.afterSignUpPathFor(resource) });
      } else {
        const inactiveMessage = await resource.inactiveMessage();
        await this.setFlashMessageBang(
          "notice",
          `signed_up_but_${inactiveMessage.startsWith(":") ? symbolToS(inactiveMessage) : inactiveMessage}`,
        );
        await this.expireDataAfterSignInBang();
        await this.respondWith(resource, {
          location: this.afterInactiveSignUpPathFor(resource),
        });
      }
    } else {
      this.cleanUpPasswords(resource);
      this.setMinimumPasswordLength();
      await this.respondWith(resource);
    }
  }

  async edit(): Promise<void> {
    await this.render("edit");
  }

  async update(block?: Block): Promise<void> {
    const current = (await rbFSend(this, `current${camelize(this.resourceName())}`)) as Resource;
    this.setResource(
      await (this.resourceClass() as ResourceClass).toAdapter().getBang(current.toKey()),
    );
    const resource = this.resource() as Resource;
    let prevUnconfirmedEmail;
    if (rbObjRespondTo(resource, "unconfirmed_email")) {
      prevUnconfirmedEmail = resource.unconfirmed_email;
    }

    const resourceUpdated = await this.updateResource(resource, this.accountUpdateParams());
    if (block) await rbProcCall(block, resource);
    if (resourceUpdated) {
      await this.setFlashMessageForUpdate(resource, prevUnconfirmedEmail);
      if (this.isSignInAfterChangePassword()) {
        await this.bypassSignIn(resource, { scope: this.resourceName() });
      }

      await this.respondWith(resource, { location: this.afterUpdatePathFor(resource) });
    } else {
      this.cleanUpPasswords(resource);
      this.setMinimumPasswordLength();
      await this.respondWith(resource);
    }
  }

  async destroy(block?: Block): Promise<void> {
    const resource = this.resource() as Resource;
    await resource.destroy();
    if (Devise.signOutAllScopes) await this.signOut();
    else await this.signOut(this.resourceName());
    await this.setFlashMessageBang("notice", "destroyed");
    if (block) await rbProcCall(block, resource);
    await this.respondWithNavigational(
      resource,
      rbBlock(() =>
        this.redirectTo(this.afterSignOutPathFor(this.resourceName()), {
          status: (Devise.responder as { redirectStatus: ":found" }).redirectStatus,
        }),
      ),
    );
  }

  async cancel(): Promise<void> {
    await this.expireDataAfterSignInBang();
    await this.redirectTo(this.newRegistrationPath(this.resourceName()));
  }

  /** @internal */
  protected updateResource(resource: Resource, params: unknown): Promise<unknown> {
    return resource.updateWithPassword(params);
  }

  /** @internal */
  protected async buildResource(hash: unknown = {}): Promise<void> {
    this.setResource(
      await (this.resourceClass() as ResourceClass).newWithSession(hash, this.session),
    );
  }

  /** @internal */
  protected signUp(resourceName: string, resource: unknown): Promise<unknown> {
    return this.signIn(resourceName, resource);
  }

  /** @internal */
  protected async afterSignUpPathFor(resource: unknown): Promise<unknown> {
    if (this.isNavigationalFormat()) return await this.afterSignInPathFor(resource);
    return null;
  }

  /** @internal */
  protected afterInactiveSignUpPathFor(resource: unknown): string {
    const scope = Devise.Mapping!.findScopeBang(resource);
    const routerName = Devise.mappings[scope].routerName;
    const context = routerName ? rbFSend(this, routerName) : this;
    return rbObjRespondTo(context, "rootPath")
      ? (context as { rootPath(): string }).rootPath()
      : "/";
  }

  /** @internal */
  protected afterUpdatePathFor(resource: unknown): string {
    return this.isSignInAfterChangePassword()
      ? this.signedInRootPath(resource)
      : this.newSessionPath(this.resourceName());
  }

  /** @internal */
  protected async authenticateScopeBang(): Promise<void> {
    const name = camelize(this.resourceName());
    await rbFSend(this, `authenticate${name}Bang`, { force: true });
    this.setResource(await rbFSend(this, `current${name}`));
  }

  /** @internal */
  protected isSignInAfterChangePassword(): boolean {
    if (isBlank(hashAref(this.accountUpdateParams() as object, "password"))) return true;

    return (this.resourceClass() as ResourceClass).signInAfterChangePassword;
  }

  /** @internal */
  protected signUpParams(): unknown {
    return this.deviseParameterSanitizer().sanitize("signUp");
  }

  /** @internal */
  protected accountUpdateParams(): unknown {
    return this.deviseParameterSanitizer().sanitize("accountUpdate");
  }

  /** @internal */
  protected override translationScope(): string {
    return "devise.registrations";
  }

  /** @internal */
  private async setFlashMessageForUpdate(
    resource: Resource,
    prevUnconfirmedEmail: unknown,
  ): Promise<void> {
    if (!this.isFlashingFormat()) return;

    const flashKey = this.isUpdateNeedsConfirmation(resource, prevUnconfirmedEmail)
      ? "update_needs_confirmation"
      : this.isSignInAfterChangePassword()
        ? "updated"
        : "updated_but_not_signed_in";
    await this.setFlashMessage("notice", flashKey);
  }

  /** @internal */
  private isUpdateNeedsConfirmation(resource: Resource, previous: unknown): boolean {
    return (
      rbObjRespondTo(resource, "isPendingReconfirmation") &&
      resource.isPendingReconfirmation() &&
      previous !== resource.unconfirmed_email
    );
  }
}

constSet(Devise, "RegistrationsController", RegistrationsController);
