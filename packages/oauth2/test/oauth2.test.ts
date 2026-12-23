import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OAuth2 } from "../lib/oauth2.js";

describe("OAuth2", () => {
  it("silence_extra_tokens_warning is a boolean", () => {
    const value = OAuth2.config().silenceExtraTokensWarning;
    expect(value === true || value === false).toBe(true);
  });

  describe(".configure", () => {
    const configure = () =>
      OAuth2.configure((config) => {
        config.silenceExtraTokensWarning = true;
        config.silenceNoTokensWarning = true;
      });

    const reset = () =>
      OAuth2.configure((config) => {
        config.silenceExtraTokensWarning = false;
        config.silenceNoTokensWarning = false;
      });
    beforeEach(reset);
    afterEach(reset);

    it("can change setting of silence_extra_tokens_warning", async () => {
      await expect(configure).toChange(() => OAuth2.config().silenceExtraTokensWarning, {
        from: false,
        to: true,
      });
    });

    it("can change setting of silence_no_tokens_warning", async () => {
      await expect(configure).toChange(() => OAuth2.config().silenceNoTokensWarning, {
        from: false,
        to: true,
      });
    });
  });
});
