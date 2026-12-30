import type { Parameters } from "@blazetrails/actionpack";
import { camelize } from "@blazetrails/activesupport";
import { Devise, type DeviseAssigns } from "@blazetrails/devise";
import { DeviseController } from "@blazetrails/devise/app/controllers/devise-controller";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { rbFSend, rtest } from "@blazetrails/ruby-compat/object";

type Resource = {
  isNeedParanoidVerification(): boolean;
  verifyCode(code: unknown): Promise<unknown>;
};

declare module "@blazetrails/devise/namespaces" {
  interface DeviseNamespace {
    ParanoidVerificationCodeController?: typeof ParanoidVerificationCodeController;
  }
}

export class ParanoidVerificationCodeController extends DeviseController {
  /** @noRailsEquivalent PERMANENT */
  declare storedLocationFor: (resourceOrScope: unknown) => Promise<unknown>;

  static {
    this.beforeAction(":verifyRequestedFormatBang");
    this.skipBeforeAction(":handleParanoidVerification");
    this.beforeAction(":skipParanoidVerification", { only: ["show", "update"] });
    this.prependBeforeAction(":authenticateScopeBang", { only: ["show", "update"] });
  }

  async show(): Promise<void> {
    await this.respondWith(this.resource());
  }

  async update(): Promise<void> {
    const resource = this.resource() as Resource;
    if (rtest(await resource.verifyCode(this.resourceParams().get("paranoid_verification_code")))) {
      hashAset(await this.warden.session(this.scope()), "paranoid_verify", false);
      await this.setFlashMessage("notice", "updated");
      await this.bypassSignIn(resource, { scope: this.scope() });
      await this.respondWith(
        {},
        { location: await this.afterParanoidVerificationCodeUpdatePathFor(resource) },
      );
    } else {
      await this.respondWith(resource, { action: "show" });
    }
  }

  async afterParanoidVerificationCodeUpdatePathFor(_resource: unknown): Promise<unknown> {
    const stored = await this.storedLocationFor(this.scope());
    return rtest(stored) ? stored : Symbol.for("root");
  }

  /** @internal */
  protected async skipParanoidVerification(): Promise<void> {
    const resource = this.resource() as Resource | null;
    if (resource != null && resource.isNeedParanoidVerification()) return;

    await this.redirectTo(Symbol.for("root"));
  }

  /** @internal */
  protected override resourceParams(): Parameters {
    const permittedParams = ["paranoid_verification_code"];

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

Devise.ParanoidVerificationCodeController = ParanoidVerificationCodeController;

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "devise/paranoid-verification-code": DeviseAssigns;
  }
}
