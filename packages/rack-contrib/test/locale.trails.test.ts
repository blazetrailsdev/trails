import * as I18n from "@blazetrails/i18n";
import { MockRequest, type RackApp, type RackEnv } from "@blazetrails/rack";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Locale } from "../lib/contrib/locale.js";

function envFor(header: string): RackEnv {
  return MockRequest.envFor("/", { HTTP_ACCEPT_LANGUAGE: header });
}

describe("Rack::Locale", () => {
  beforeEach(() => {
    I18n.setEnforceAvailableLocales(false);
    I18n.setLocale("en");
  });
  afterEach(() => {
    I18n.setLocale("en");
    I18n.setEnforceAvailableLocales(true);
  });

  it("keeps the locale of one request out of another that runs at the same time", async () => {
    const release: Record<string, () => void> = {};
    const seen: Record<string, unknown> = {};
    const app: RackApp = async (env) => {
      const locale = env["rack.locale"] as string;
      await new Promise<void>((resolve) => (release[locale] = resolve));
      seen[locale] = I18n.locale();
      return [200, {}, []];
    };
    const middleware = new Locale(app);
    const fr = middleware.call(envFor("fr"));
    const de = middleware.call(envFor("de"));
    release["fr"]();
    await fr;
    release["de"]();
    await de;
    expect(seen).toEqual({ fr: "fr", de: "de" });
    expect(I18n.locale()).toBe("en");
  });

  it("falls back to the default locale for an empty language tag", async () => {
    const env = envFor(",en;q=0.5");
    I18n.setDefaultLocale("de");
    try {
      await new Locale(async () => [200, {}, []]).call(env);
    } finally {
      I18n.setDefaultLocale("en");
    }
    expect(env["rack.locale"]).toBe("de");
  });
});
