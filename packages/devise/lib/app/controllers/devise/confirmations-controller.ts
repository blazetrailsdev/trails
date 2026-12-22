import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Devise } from "../../../namespaces.js";
import { DeviseController } from "../devise-controller.js";

type Block = (...args: unknown[]) => unknown;
type Resource = { errors: { isEmpty(): boolean; clear(): void } };
type ResourceClass = (new () => Resource) & {
  sendConfirmationInstructions(attributes: unknown): Promise<Resource>;
  confirmByToken(confirmationToken: unknown): Promise<Resource>;
};

export class ConfirmationsController extends DeviseController {
  new(): void {
    this.setResource(new (this.resourceClass() as ResourceClass)());
  }

  async create(block?: Block): Promise<void> {
    this.setResource(
      await (this.resourceClass() as ResourceClass).sendConfirmationInstructions(
        this.resourceParams(),
      ),
    );
    if (block) await rbProcCall(block, this.resource());

    if (await this.isSuccessfullySent(this.resource() as Resource)) {
      await this.respondWith(
        {},
        { location: this.afterResendingConfirmationInstructionsPathFor(this.resourceName()) },
      );
    } else {
      await this.respondWith(this.resource());
    }
  }

  async show(block?: Block): Promise<void> {
    this.setResource(
      await (this.resourceClass() as ResourceClass).confirmByToken(
        this.params.get("confirmation_token"),
      ),
    );
    if (block) await rbProcCall(block, this.resource());
    const resource = this.resource() as Resource;

    if (resource.errors.isEmpty()) {
      await this.setFlashMessageBang("notice", "confirmed");
      await this.respondWithNavigational(
        resource,
        rbBlock(async () =>
          this.redirectTo(await this.afterConfirmationPathFor(this.resourceName(), resource)),
        ),
      );
    } else {
      await this.respondWithNavigational(
        resource.errors,
        { status: ":unprocessable_entity" },
        rbBlock(() => this.render("new")),
      );
    }
  }

  /** @internal */
  protected afterResendingConfirmationInstructionsPathFor(resourceName: string): unknown {
    return this.isNavigationalFormat() ? this.newSessionPath(resourceName) : "/";
  }

  /** @internal */
  protected async afterConfirmationPathFor(
    resourceName: string,
    resource: unknown,
  ): Promise<string> {
    if (await this.isSignedIn(resourceName)) {
      return this.signedInRootPath(resource);
    } else {
      return this.newSessionPath(resourceName);
    }
  }

  /** @internal */
  protected override translationScope(): string {
    return "devise.confirmations";
  }
}

constSet(Devise, "ConfirmationsController", ConfirmationsController);
