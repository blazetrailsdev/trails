import { describe, expect, it } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import "../../spec-helper.js";
import { requestTest } from "../../support/request-test.js";

describe("Devise::PasskeyAuthenticationOptionsController", () => {
  const spec = requestTest();

  describe("POST #create", () => {
    it("stores the challenge in session and returns it as json", async () => {
      const { t } = spec;
      await t.post(t.accountPasskeyAuthenticationOptionsPath());

      expect(t.response.status).toBe(200);

      const json = t.json();
      expect(isPresent(json["challenge"])).toBeTruthy();
      expect(await t.sessionValue("authentication_challenge")).toBe(json["challenge"]);
    });

    it("generates a new challenge on each request", async () => {
      const { t } = spec;
      await t.post(t.accountPasskeyAuthenticationOptionsPath());
      const firstChallenge = await t.sessionValue("authentication_challenge");

      await t.post(t.accountPasskeyAuthenticationOptionsPath());
      const secondChallenge = await t.sessionValue("authentication_challenge");

      expect(isPresent(firstChallenge)).toBeTruthy();
      expect(secondChallenge).not.toBe(firstChallenge);
    });
  });
});
