import * as I18n from "@blazetrails/i18n";
import { Builder, Lint, MockRequest, type MockResponse } from "@blazetrails/rack";
import { beforeEach, describe, expect, it } from "vitest";
import { Locale } from "../lib/contrib/locale.js";

describe("Rack::Locale", () => {
  let app: Lint;

  beforeEach(() => {
    I18n.setAvailableLocales(["en", "dk", "en-gb", "es", "zh"]);
    I18n.setDefaultLocale("en");
    app = new Lint(
      new Builder(null, {}, (b) => {
        b.use(Locale);
        b.run(async (_env) => [200, {}, [String(I18n.locale())]]);
      }),
    );
  });

  async function responseWithLanguages(acceptLanguages: string | null): Promise<MockResponse> {
    if (acceptLanguages != null) {
      return new MockRequest(app).get("/", { HTTP_ACCEPT_LANGUAGE: acceptLanguages });
    } else {
      return new MockRequest(app).get("/", {});
    }
  }

  async function enforceAvailableLocales(
    enforce: boolean,
    block: () => Promise<void>,
  ): Promise<void> {
    const defaultEnforce = I18n.enforceAvailableLocales();
    try {
      I18n.setEnforceAvailableLocales(enforce);
      await block();
    } finally {
      I18n.setEnforceAvailableLocales(defaultEnforce);
    }
  }

  it("should use I18n.default_locale if no languages are requested", async () => {
    I18n.setDefaultLocale("zh");
    expect((await responseWithLanguages(null)).body).toBe("zh");
  });

  it("should treat an empty qvalue as 1.0", async () => {
    expect((await responseWithLanguages("en,es;q=0.95")).body).toBe("en");
  });

  it("should set the Content-Language response header", async () => {
    const headers = (await responseWithLanguages("de;q=0.7,dk;q=0.9")).headers;
    expect(headers["content-language"]).toBe("dk");
  });

  it("should pick the language with the highest qvalue", async () => {
    expect((await responseWithLanguages("en;q=0.9,es;q=0.95")).body).toBe("es");
  });

  it("should ignore spaces between comma separated field values", async () => {
    expect((await responseWithLanguages("en;q=0.9, es;q=0.95")).body).toBe("es");
  });

  it("should ignore spaces within quality value", async () => {
    expect((await responseWithLanguages("en; q=0.9,es; q=0.95")).body).toBe("es");
  });

  it("should retain full language codes", async () => {
    expect((await responseWithLanguages("en-gb,en-us;q=0.95;en")).body).toBe("en-gb");
  });

  it("should match languages with variants", async () => {
    expect((await responseWithLanguages("pt;Q=0.9,es-CL")).body).toBe("es");
  });

  it("should skip * if it is followed by other languages", async () => {
    expect((await responseWithLanguages("*,dk;q=0.5")).body).toBe("dk");
  });

  it("should use default locale if there is only *", async () => {
    expect((await responseWithLanguages("*")).body).toBe("en");
  });

  it("should ignore languages with q=0", async () => {
    expect((await responseWithLanguages("dk;q=0")).body).toBe(String(I18n.defaultLocale()));
  });

  it("should handle Q=", async () => {
    expect((await responseWithLanguages("en;Q=0.9,es;Q=0.95")).body).toBe("es");
  });

  it("should reset the I18n locale after the response", async () => {
    I18n.setLocale("es");
    await responseWithLanguages("en,de;q=0.8");
    expect(I18n.locale()).toBe("es");
  });

  it("should pick the available language", async () => {
    await enforceAvailableLocales(true, async () => {
      expect((await responseWithLanguages("ch,en;q=0.9,es;q=0.95")).body).toBe("es");
    });
  });

  it("should match languages case insensitively", async () => {
    await enforceAvailableLocales(true, async () => {
      expect((await responseWithLanguages("EN;q=0.9,ES;q=0.95")).body).toBe("es");
    });
  });

  it("should use default_locale if there is no matching language while enforcing available_locales", async () => {
    I18n.setDefaultLocale("zh");
    await enforceAvailableLocales(true, async () => {
      expect((await responseWithLanguages("ja")).body).toBe("zh");
    });
  });

  it("when not enforce should pick the language with the highest qvalue", async () => {
    await enforceAvailableLocales(false, async () => {
      expect((await responseWithLanguages("ch,en;q=0.9")).body).toBe("ch");
    });
  });
});
