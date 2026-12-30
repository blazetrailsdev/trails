import { Builder as OmniAuthBuilder, OmniAuth } from "@blazetrails/omniauth";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { afterEach, beforeEach } from "vitest";
import "../lib/omniauth-auth0.js";

OmniAuth.config().logger = new Logger(null);

const SESSION_SECRET = "9771aff2c634257053c62ba072c54754bd2cc92739b37e81c3eda505da48c2ec";

export interface ApplicationOptions {
  clientId?: string | null;
  clientSecret?: string | null;
  domain?: string | null;
  [option: string]: unknown;
}

export function makeApplication({
  clientId = "CLIENT_ID",
  clientSecret = "CLIENT_SECRET",
  domain = "samples.auth0.com",
  ...options
}: ApplicationOptions = {}): Session {
  return new Session(
    new Builder(null, {}, (b) => {
      b.use(Cookie, { secret: SESSION_SECRET });
      b.use(OmniAuthBuilder, {}, (builder: OmniAuthBuilder) => {
        builder.provider("auth0", clientId, clientSecret, domain, options);
      });
      b.run((async (env: Record<string, unknown>) => [
        200,
        {},
        [JSON.stringify(env["omniauth.auth"] ?? null)],
      ]) as unknown as RackApp);
    }).toApp() as RackApp,
  );
}

export function useOpenRequestPhase(): void {
  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;
  let allowedRequestMethods: string[];

  beforeEach(() => {
    const config = OmniAuth.config();
    validationPhase = config.requestValidationPhase();
    allowedRequestMethods = config.allowedRequestMethods;
    config.setRequestValidationPhase(null);
    config.allowedRequestMethods = ["get", "post"];
  });

  afterEach(() => {
    const config = OmniAuth.config();
    config.setRequestValidationPhase(validationPhase);
    config.allowedRequestMethods = allowedRequestMethods;
  });
}
