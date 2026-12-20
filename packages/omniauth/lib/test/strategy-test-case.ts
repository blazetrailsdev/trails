import { Builder, type RackApp } from "@blazetrails/rack";
import { defineModule } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rtest } from "@blazetrails/ruby-compat/object";
import { PhonySession } from "./phony-session.js";

/** @noRailsEquivalent PERMANENT */
export interface StrategyTestCaseHost {
  appResponse(): unknown;
  strategy(): unknown[];
  lastRequest(): { env: Record<string, unknown> };
}

function app(this: StrategyTestCaseHost): RackApp {
  const resp = this.appResponse();
  const builder = new Builder();
  builder.use(PhonySession);
  builder.use(...(this.strategy() as [unknown, ...unknown[]]));
  const endpoint = (env: Record<string, unknown>) => [
    404,
    { "Content-Type": "text/plain" },
    [rtest(resp) ? resp : String("omniauth.auth" in env)],
  ];
  builder.run(endpoint as never);
  return builder.toApp() as RackApp;
}

function appResponse(this: StrategyTestCaseHost): unknown {
  return null;
}

function session(this: StrategyTestCaseHost): unknown {
  return this.lastRequest().env["rack.session"];
}

function strategy(this: StrategyTestCaseHost): unknown[] {
  const error = new NotImplementedError("Including specs must define #strategy");
  throw error;
}

export const StrategyTestCase = defineModule({ app, appResponse, session, strategy });
