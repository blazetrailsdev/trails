import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { Devise } from "@blazetrails/devise";
import "../lib/passwordless.js";

describe("Devise::Passwordless", () => {
  it("has a version number", () => {
    expect(Devise.Passwordless.VERSION).not.toBeNull();
  });

  describe("check_filter_parameters", () => {
    const warnMsg = Devise.Passwordless.FILTER_PARAMS_WARNING + "\n";

    describe("symbol keys", () => {
      it("warns if :token is not filtered", async () => {
        const params = ["password", "passwordConfirmation"];
        await expect(() => Devise.Passwordless.checkFilterParameters(params)).toOutput(
          warnMsg,
          "stderr",
        );
      });

      it("doesn't warn if :token is filtered", async () => {
        const params = ["token", "password", "passwordConfirmation"];
        await expect(() => Devise.Passwordless.checkFilterParameters(params)).not.toOutput(
          warnMsg,
          "stderr",
        );
      });
    });

    describe("string keys", () => {
      it("warns if :token is not filtered", async () => {
        const params = ["password", "password_confirmation"];
        await expect(() => Devise.Passwordless.checkFilterParameters(params)).toOutput(
          warnMsg,
          "stderr",
        );
      });

      it("doesn't warn if :token is filtered", async () => {
        const params = ["token", "password", "password_confirmation"];
        await expect(() => Devise.Passwordless.checkFilterParameters(params)).not.toOutput(
          warnMsg,
          "stderr",
        );
      });
    });

    describe("regex keys", () => {
      it("doesn't warn if :token is not filtered", async () => {
        const params = ["password", "passwordConfirmation", /foo/];
        await expect(() => Devise.Passwordless.checkFilterParameters(params)).not.toOutput(
          warnMsg,
          "stderr",
        );
      });

      it("doesn't warn if :token is filtered", async () => {
        const params = ["token", "token", "password", "passwordConfirmation", /foo/];
        await expect(() => Devise.Passwordless.checkFilterParameters(params)).not.toOutput(
          warnMsg,
          "stderr",
        );
      });
    });
  });
});
