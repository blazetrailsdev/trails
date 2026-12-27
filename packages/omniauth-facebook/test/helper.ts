import { OmniAuth } from "@blazetrails/omniauth";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { afterAll, beforeAll, vi } from "vitest";
import { Facebook } from "../lib/omniauth-facebook.js";

OmniAuth.config().logger = new Logger(null);

type Params = Record<string, unknown>;

export function useTestMode(): void {
  beforeAll(() => {
    OmniAuth.config().testMode = true;
  });

  afterAll(() => {
    OmniAuth.config().testMode = false;
  });
}

export class StrategyTestCase {
  request: Params = {
    params: {},
    cookies: {},
    env: {},
    scheme: "http",
    isSsl: false,
    url: "http://example.org/",
  };
  clientId = "123";
  clientSecret = "53cr3tz";
  options: Params = {};
  facebookApiVersion = Facebook.DEFAULT_FACEBOOK_API_VERSION;
  private _strategy?: Facebook;

  strategy(): Facebook {
    if (this._strategy == null) {
      this._strategy = new Facebook(null, this.clientId, this.clientSecret, this.options);
      vi.spyOn(this._strategy, "request").mockImplementation(() => this.request as never);
    }
    return this._strategy;
  }
}
