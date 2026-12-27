import { describe, expect, it } from "vitest";
import { integrationSession, parsedBody } from "../test-helper.js";

describe("Inertia encrypt history", () => {
  describe("with default config", () => {
    it("omits encryptHistory", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.encryptHistoryDefaultConfigPath(), { headers: headers });
      expect(parsedBody(t)).not.toHaveKey("encryptHistory");
      expect(parsedBody(t)).not.toHaveKey("clearHistory");
    });
  });

  describe("with encrypt history config", () => {
    it("returns encryptHistory true", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.encryptHistoryEncryptHistoryPath(), { headers: headers });
      expect(parsedBody(t).encryptHistory).toBe(true);
      expect(parsedBody(t)).not.toHaveKey("clearHistory");
    });
  });

  describe("with override config", () => {
    it("omits encryptHistory", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.encryptHistoryOverrideConfigPath(), { headers: headers });
      expect(parsedBody(t)).not.toHaveKey("encryptHistory");
      expect(parsedBody(t)).not.toHaveKey("clearHistory");
    });
  });

  describe("with clear history", () => {
    it("returns clearHistory true", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.encryptHistoryClearHistoryPath(), { headers: headers });
      expect(parsedBody(t).clearHistory).toBe(true);
    });
  });

  describe("with clear history on redirect", () => {
    it("returns clearHistory true after the redirect", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.post(t.encryptHistoryClearHistoryAfterRedirectPath(), { headers: headers });
      expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
      expect(await t.session().get("inertia_clear_history")).toBe(true);
      await t.followRedirectBang();
      expect(t.response.body).toContain("&quot;clearHistory&quot;:true");
      await t.get(t.emptyTestPath(), { headers: headers });
      expect(parsedBody(t)).not.toHaveKey("clearHistory");
    });
  });

  describe("with clear history on a see_other redirect", () => {
    it("returns clearHistory true after the redirect", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.delete(t.encryptHistoryClearHistoryAfterSeeOtherRedirectPath(), { headers: headers });
      expect(t.response.status).toBe(303);
      expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
      expect(await t.session().get("inertia_clear_history")).toBe(true);
      await t.followRedirectBang();
      expect(t.response.body).toContain("&quot;clearHistory&quot;:true");
      await t.get(t.emptyTestPath(), { headers: headers });
      expect(parsedBody(t)).not.toHaveKey("clearHistory");
    });
  });

  describe("with preserve fragment", () => {
    it("does not include preserveFragment by default", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.encryptHistoryDefaultConfigPath(), { headers: headers });
      expect(parsedBody(t)).not.toHaveKey("preserveFragment");
    });

    it("returns preserveFragment true", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.get(t.encryptHistoryPreserveFragmentPath(), { headers: headers });
      expect(parsedBody(t).preserveFragment).toBe(true);
    });
  });

  describe("with preserve fragment on redirect", () => {
    it("returns preserveFragment true after the redirect", async () => {
      const t = integrationSession();

      const headers = { "X-Inertia": true };
      await t.post(t.encryptHistoryPreserveFragmentAfterRedirectPath(), { headers: headers });
      expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
      expect(await t.session().get("inertia_preserve_fragment")).toBe(true);
      await t.followRedirectBang();
      expect(t.response.body).toContain("&quot;preserveFragment&quot;:true");
      await t.get(t.emptyTestPath(), { headers: headers });
      expect(parsedBody(t)).not.toHaveKey("preserveFragment");
    });
  });
});
