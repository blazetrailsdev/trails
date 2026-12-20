import { humanize } from "@blazetrails/activesupport";
import { TopLevel, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Devise } from "../../../namespaces.js";
import { DeviseController } from "../devise-controller.js";

type Request = { env: Record<string, unknown>; getHeader(name: string): unknown };
type OmniAuthError = { errorReason?: unknown; error?: unknown };

export class OmniauthCallbacksController extends DeviseController {
  static {
    this.prependBeforeAction(function (this: OmniauthCallbacksController) {
      this.request.env["devise.skip_timeout"] = true;
    });
  }

  async passthru(): Promise<void> {
    await this.render({ status: 404, plain: "Not found. Authentication passthru." });
  }

  async failure(): Promise<void> {
    await this.setFlashMessageBang("alert", "failure", {
      kind: TopLevel.OmniAuth!.Utils.camelize((this.failedStrategy() as { name: string }).name),
      reason: this.failureMessage(),
    });
    await this.redirectTo(this.afterOmniauthFailurePathFor(this.resourceName()) as string);
  }

  /** @internal */
  protected failedStrategy(): unknown {
    const request = this.request as unknown as Request;
    return rbObjRespondTo(request, "getHeader")
      ? request.getHeader("omniauth.error.strategy")
      : request.env["omniauth.error.strategy"];
  }

  /** @internal */
  protected failureMessage(): string | null {
    const request = this.request as unknown as Request;
    const exception = (
      rbObjRespondTo(request, "getHeader")
        ? request.getHeader("omniauth.error")
        : request.env["omniauth.error"]
    ) as OmniAuthError;
    let error: unknown = null;
    if (rbObjRespondTo(exception, "errorReason")) error = exception.errorReason;
    if (!rtest(error) && rbObjRespondTo(exception, "error")) error = exception.error;
    if (!rtest(error))
      error = String(
        (rbObjRespondTo(request, "getHeader")
          ? request.getHeader("omniauth.error.type")
          : request.env["omniauth.error.type"]) ?? "",
      );
    return rtest(error) ? humanize(String(error)) : null;
  }

  /** @internal */
  protected afterOmniauthFailurePathFor(scope: string): unknown {
    return this.newSessionPath(scope);
  }

  /** @internal */
  protected override translationScope(): string {
    return "devise.omniauth_callbacks";
  }
}

Devise.OmniauthCallbacksController = OmniauthCallbacksController;
