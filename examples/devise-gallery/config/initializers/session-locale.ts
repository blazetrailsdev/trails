import { I18n } from "@blazetrails/activesupport";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { Manager } from "@blazetrails/warden";

/**
 * Answers each request in the language that `LocalesController` put in the session. It goes around
 * Warden, since a controller callback ends too early for some of Warden's messages, such as a
 * session ended by another sign-in.
 */
export class SessionLocale {
  private app: RackApp;

  constructor(app: RackApp) {
    this.app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const session = env["rack.session"] as { get(key: string): unknown };
    const locale = (await session.get("locale")) as string | null;
    return await I18n.withLocale(
      locale,
      async () => (await rbProcCall(this.app, env)) as RackResponse,
    );
  }
}

constSet(TopLevel, "SessionLocale", SessionLocale);

Trails.application.config.middleware.insertBefore(Manager, SessionLocale);
