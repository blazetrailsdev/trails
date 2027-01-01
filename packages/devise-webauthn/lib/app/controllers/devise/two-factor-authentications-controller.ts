import type { Base } from "@blazetrails/activerecord";
import { I18n, isPresent } from "@blazetrails/activesupport";
import {
  DeviseController,
  type DeviseAssigns,
} from "@blazetrails/devise/app/controllers/devise-controller.js";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Devise } from "../../../namespaces.js";
import { PendingTwoFactorSignIn } from "../../../webauthn/pending-two-factor-sign-in.js";

type Options = Record<string, unknown>;
type Block = (...args: unknown[]) => unknown;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TwoFactorAuthenticationsController extends PendingTwoFactorSignIn {}

export class TwoFactorAuthenticationsController extends DeviseController {
  static {
    include(this, PendingTwoFactorSignIn);

    this.prependBeforeAction(":setResource", { only: "new" });
    this.prependBeforeAction(":ensureSignInInitiated");
    this.prependBeforeAction(":requireNoAuthentication");
  }

  /** @internal */
  declare protected _resource?: Base;

  new(): void | Promise<void> {}

  async create(block?: Block): Promise<void> {
    await this.setResource(
      await this.warden.authenticateBang("webauthnTwoFactorAuthenticatable", this.authOptions()),
    );
    await this.setFlashMessageBang("notice", "signed_in", { scope: "devise.sessions" });
    await this.signIn(this.resourceName(), this.resource());
    if (block) await rbProcCall(block, this.resource());
    await this.respondWith(this.resource(), {
      location: await this.afterSignInPathFor(this.resource()),
    });
  }

  /** @internal */
  protected authOptions(): Options {
    return {
      scope: this.resourceName(),
      recall: `${this.controllerPath()}#new`,
      locale: I18n.locale(),
    };
  }

  /** @internal */
  private async ensureSignInInitiated(): Promise<void> {
    if (isPresent(await this.twoFactorSignInAttemptFor(this.resourceName()))) return;

    if (!this.isNavigationalFormat())
      kernelThrow("warden", { scope: this.resourceName(), message: ":sign_in_not_initiated" });

    await this.setFlashMessageBang("alert", "sign_in_not_initiated", { scope: "devise.failure" });
    await this.redirectTo(this.newSessionPath(this.resourceName()));
  }

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  protected override async setResource(newResource?: unknown): Promise<unknown> {
    if (newResource !== undefined && typeof newResource !== "function")
      return super.setResource(newResource);
    return (this._resource = await (
      this.resourceClass() as { find(id: unknown): Promise<Base> }
    ).find((await this.twoFactorSignInAttemptFor(this.resourceName()))!["id"]));
  }
}

constSet(Devise, "TwoFactorAuthenticationsController", TwoFactorAuthenticationsController);

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "devise/two-factor-authentications": DeviseAssigns;
  }
}
