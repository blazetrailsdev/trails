import { I18n } from "@blazetrails/activesupport";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { Manager } from "@blazetrails/warden";

type Session = { get(key: string): unknown; set(key: string, value: string): unknown };

/**
 * Answers each request in the language that `LocalesController` put in the session. It goes around
 * Warden, since a controller callback ends too early for some of Warden's messages, such as a
 * session ended by another sign-in. That one clears the session, so the language is put back.
 */
export class SessionLocale {
  private app: RackApp;

  constructor(app: RackApp) {
    this.app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const session = () => env["rack.session"] as Session;
    const locale = (await session().get("locale")) as string | null;
    const response = await I18n.withLocale(locale, () => rbProcCall(this.app, env));
    if (locale != null && (await session().get("locale")) == null) {
      await session().set("locale", locale);
    }
    return response as RackResponse;
  }
}

constSet(TopLevel, "SessionLocale", SessionLocale);

Trails.application.config.middleware.insertBefore(Manager, SessionLocale);
