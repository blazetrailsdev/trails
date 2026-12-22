import { DeviseController } from "@blazetrails/devise/app/controllers/devise-controller.js";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Devise } from "../../../namespaces.js";

type Options = Record<string, unknown>;
type Block = (...args: unknown[]) => unknown;

export class MagicLinksController extends DeviseController {
  static {
    this.prependBeforeAction(":requireNoAuthentication", { only: "show" });
    this.prependBeforeAction(":allowParamsAuthenticationBang", { only: "show" });
    this.prependBeforeAction(
      function (this: MagicLinksController) {
        this.request.env["devise.skip_timeout"] = true;
      },
      { only: ["show"] },
    );
  }

  async show(block?: Block): Promise<void> {
    this.setResource(await this.warden.authenticateBang(this.authOptions()));
    await this.setFlashMessageBang("notice", "signed_in");
    await this.signIn(this.resourceName(), this.resource());
    if (block) await rbProcCall(block, this.resource());
    await this.redirectTo(await this.afterSignInPathFor(this.resource()));
  }

  /** @internal */
  protected authOptions(): Options {
    const mapping = Devise.mappings[this.resourceName()];
    return { scope: this.resourceName(), recall: `${mapping.controllers.get("sessions")}#new` };
  }

  /** @internal */
  protected override translationScope(): string {
    return "devise.sessions";
  }

  /** @internal */
  private createParams(): unknown {
    return (this.resourceParams() as { permit(...filters: string[]): unknown }).permit(
      "email",
      "rememberMe",
    );
  }
}

Devise.MagicLinksController = MagicLinksController;
