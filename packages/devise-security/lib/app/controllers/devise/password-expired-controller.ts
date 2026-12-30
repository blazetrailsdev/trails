import type { Parameters } from "@blazetrails/actionpack";
import { camelize, extend } from "@blazetrails/activesupport";
import { Devise, type DeviseAssigns } from "@blazetrails/devise";
import { DeviseController } from "@blazetrails/devise/app/controllers/devise-controller";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { rbFSend, rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import { DatabaseAuthenticatablePatch } from "../../../models/database-authenticatable-patch.js";

type Block = (...args: unknown[]) => unknown;
type Resource = {
  errors: { isEmpty(): boolean };
  isNeedChangePassword(): boolean;
  updateWithPassword(params: unknown): Promise<unknown>;
};

declare module "@blazetrails/devise/namespaces" {
  interface DeviseNamespace {
    PasswordExpiredController?: typeof PasswordExpiredController;
  }
}

export class PasswordExpiredController extends DeviseController {
  /** @noRailsEquivalent PERMANENT */
  declare storedLocationFor: (resourceOrScope: unknown) => Promise<unknown>;

  static {
    this.beforeAction(":verifyRequestedFormatBang");
    this.skipBeforeAction(":handlePasswordChange");
    this.beforeAction(":skipPasswordChange", { only: ["show", "update"] });
    this.prependBeforeAction(":authenticateScopeBang", { only: ["show", "update"] });
  }

  async show(): Promise<void> {
    await this.respondWith(this.resource());
  }

  async update(block?: Block): Promise<void> {
    const resource = this.resource() as Resource;
    extend(resource, DatabaseAuthenticatablePatch);
    await resource.updateWithPassword(this.resourceParams());

    if (block) await rbProcCall(block, resource);

    if (resource.errors.isEmpty()) {
      hashAset(await this.warden.session(this.scope()), "password_expired", false);
      await this.setFlashMessage("notice", "updated");
      await this.bypassSignIn(resource, { scope: this.scope() });
      await this.respondWith(
        {},
        { location: await this.afterPasswordExpiredUpdatePathFor(resource) },
      );
    } else {
      this.cleanUpPasswords(resource);
      await this.respondWith(resource, { action: "show" });
    }
  }

  async afterPasswordExpiredUpdatePathFor(_resource: unknown): Promise<unknown> {
    const stored = await this.storedLocationFor(this.scope());
    return rtest(stored) ? stored : Symbol.for("root");
  }

  /** @internal */
  protected async skipPasswordChange(): Promise<void> {
    const resource = this.resource() as Resource | null;
    if (resource != null && resource.isNeedChangePassword()) return;

    await this.redirectTo(Symbol.for("root"));
  }

  /** @internal */
  protected override resourceParams(): unknown {
    const permittedParams = ["currentPassword", "password", "passwordConfirmation"];

    return (this.params.require(this.resourceName()) as Parameters).permit(...permittedParams);
  }

  /** @internal */
  protected scope(): string {
    return this.resourceName();
  }

  /** @internal */
  protected async authenticateScopeBang(): Promise<void> {
    const name = camelize(this.resourceName());
    await rbFSend(this, `authenticate${name}Bang`);
    this.setResource(await rbFSend(this, `current${name}`));
  }
}

Devise.PasswordExpiredController = PasswordExpiredController;

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "devise/password-expired": DeviseAssigns;
  }
}
