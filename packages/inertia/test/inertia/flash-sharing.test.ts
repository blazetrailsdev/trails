import { afterEach, describe, expect, it } from "vitest";
import { InertiaRails } from "../../lib/index.js";
import { integrationSession, parsedBody } from "../test-helper.js";

describe("flash data shared via redirect", () => {
  afterEach(() => {
    InertiaRails.configure((c) => (c.version = null));
  });
  describe("rendering flash across redirects", () => {
    it("stores flash for next request on redirect", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaFlashPath(), { headers: headers });
      expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
      expect((await t.flash()).get("inertia")).toEqual({ toast: "Hello!" });
    });

    it("includes flash in response after redirect", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaFlashPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ toast: "Hello!" });
    });

    it("keeps flash through a stale-version refresh", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaFlashPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, {
        headers: { ...headers, "X-Inertia-Version": "stale" },
      });
      expect(t.response.status).toBe(409);
      await t.get(t.emptyTestPath(), { headers: headers });
      expect(parsedBody(t).flash).toEqual({ toast: "Hello!" });
    });

    it("clears flash after rendering", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaFlashPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      await t.get(t.emptyTestPath(), { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed).not.toHaveKey("flash");
    });

    it("does not include flash key when no flash data present", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.get(t.emptyTestPath(), { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed).not.toHaveKey("flash");
    });

    it("supports flash.inertia[:key] = value syntax", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.get(t.renderWithInertiaFlashMethodPath(), { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ success: "Item saved!", notice: "Changes applied" });
    });

    it("supports flash.now.inertia for current request only", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.get(t.renderWithInertiaFlashNowPath(), { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ temporary: "current request only" });
    });

    it("does not persist flash.now.inertia to next request", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.get(t.renderWithInertiaFlashNowPath(), { headers: headers });
      await t.get(t.emptyTestPath(), { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed).not.toHaveKey("flash");
    });

    it("persists flash.now.inertia when flash.keep(:inertia) is called", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithKeptInertiaFlashNowPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ kept: "this was .now but kept" });
    });
  });

  describe("flash with errors", () => {
    it("includes both flash and errors in response", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaFlashAndErrorsPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ toast: "Saved!" });
      expect(parsed.props.errors).toEqual({ name: "is required" });
    });
  });

  describe("flash persistence across multiple redirects", () => {
    it("preserves flash from last redirect only (standard Rails behavior)", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.doubleRedirectWithFlashPath(), { headers: headers });
      expect((await t.flash()).get("inertia")).toEqual({ first: "first flash" });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      expect(t.response.status).toBe(302);
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ toast: "Hello!" });
    });
  });

  describe("flash with stale version request", () => {
    it("returns 409 with X-Inertia-Location when version is stale", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaFlashPath(), { headers: headers });
      expect((await t.flash()).get("inertia")).toEqual({ toast: "Hello!" });
      await t.get(t.emptyTestPath(), { headers: { ...headers, "X-Inertia-Version": "stale" } });
      expect(t.response.status).toBe(409);
      expect(t.response.headers.get("X-Inertia-Location")).toEqual(
        `http://www.example.com${t.emptyTestPath()}`,
      );
    });
  });

  describe("flash is at page level, not in props", () => {
    it("places flash data at page level, separate from props", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaFlashPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed).toHaveKey("flash");
      expect(parsed.props).not.toHaveKey("flash");
    });
  });

  describe("with partial update", () => {
    it("keeps flash when partial inertia request redirects", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = {
        "X-Inertia": true,
        "X-Inertia-Version": serverVersion,
        "X-Inertia-Partial-Component": "EmptyTestComponent",
        "X-Inertia-Partial-Data": "foo",
      };
      await t.post(t.redirectWithInertiaFlashPath(), { headers: headers });
      expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
      expect((await t.flash()).get("inertia")).toEqual({ toast: "Hello!" });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ toast: "Hello!" });
    });
  });

  describe("Rails flash integration", () => {
    it("supports flash: { inertia: {...} } pattern", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithFlashInertiaHashPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ toast: "Rails style!" });
    });

    it("includes notice from Rails flash", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithRailsNoticePath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ notice: "Created!" });
    });

    it("includes alert from Rails flash", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithRailsAlertPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ alert: "Something went wrong" });
    });

    it("merges Rails flash with inertia namespace", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithMixedFlashPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ notice: "Notice!", custom: "custom value" });
    });

    it("excludes non-allowlisted keys", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithNonAllowlistedKeyPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ notice: "Safe notice" });
      expect(parsed.flash).not.toHaveKey("secret_token");
    });
  });

  describe("flash_keys configuration", () => {
    afterEach(() => {
      InertiaRails.configure((c) => (c.flashKeys = ["notice", "alert"]));
    });
    it("respects custom flash_keys configuration", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      InertiaRails.configure((c) => (c.flashKeys = ["notice", "secret_token"]));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithNonAllowlistedKeyPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ notice: "Safe notice", secret_token: "super_secret" });
    });

    it("disables Rails flash when flash_keys is nil", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      InertiaRails.configure((c) => (c.flashKeys = null));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithRailsNoticePath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed).not.toHaveKey("flash");
    });

    it("still includes flash.inertia when flash_keys is nil", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      InertiaRails.configure((c) => (c.flashKeys = null));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaFlashPath(), { headers: headers });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      const parsed = JSON.parse(t.response.body);
      expect(parsed.flash).toEqual({ toast: "Hello!" });
    });
  });
});
