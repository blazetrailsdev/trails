import { humanize } from "@blazetrails/activesupport";
import { TopLevel, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Devise } from "../../../namespaces.js";
import { DeviseController } from "../devise-controller.js";

type OmniAuthRequest = { env: Record<string, unknown>; getHeader(name: string): unknown };
type Strategy = { name(): string };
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
      kind: TopLevel.OmniAuth!.Utils.camelize(this.failedStrategy().name()),
      reason: this.failureMessage(),
    });
    await this.redirectTo(this.afterOmniauthFailurePathFor(this.resourceName()));
  }

  /** @internal */
  protected failedStrategy(): Strategy {
    const request = this.request as unknown as OmniAuthRequest;
    return (
      rbObjRespondTo(request, "getHeader")
        ? request.getHeader("omniauth.error.strategy")
        : request.env["omniauth.error.strategy"]
    ) as Strategy;
  }

  /** @internal */
  protected failureMessage(): string | null {
    const request = this.request as unknown as OmniAuthRequest;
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
  protected afterOmniauthFailurePathFor(scope: string): string {
    return this.newSessionPath(scope);
  }

  /** @internal */
  protected override translationScope(): string {
    return "devise.omniauth_callbacks";
  }
}

constSet(Devise, "OmniauthCallbacksController", OmniauthCallbacksController);
