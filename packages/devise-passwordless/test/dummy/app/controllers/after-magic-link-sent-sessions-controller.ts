import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise-passwordless";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";

await rbAutoloadLoad(Devise.Passwordless, "SessionsController");
const DeviseSessionsController = Devise.Passwordless.SessionsController!;

export class AfterMagicLinkSentSessionsController extends DeviseSessionsController {
  static {
    constSet(TopLevel, "AfterMagicLinkSentSessionsController", this);
  }

  afterMagicLinkSentPathFor(..._args: unknown[]): string {
    return (
      this as unknown as { testCustomAfterMagicLinkSentRedirectBazPath(): string }
    ).testCustomAfterMagicLinkSentRedirectBazPath();
  }
}
