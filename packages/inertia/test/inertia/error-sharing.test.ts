import { afterEach, describe, expect, it } from "vitest";
import { InertiaRails } from "../../lib/index.js";
import { integrationSession } from "../test-helper.js";
import { withInertiaConfig } from "../support/helper-module.js";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { CGI } from "@blazetrails/ruby-compat/cgi";

describe("errors shared automatically", () => {
  describe("always_include_errors_hash configuration", () => {
    describe("when always_include_errors_hash is true", () => {
      withInertiaConfig({ alwaysIncludeErrorsHash: true });
      it("includes empty errors hash when no errors present", async () => {
        const t = integrationSession();

        const headers = { "X-Inertia": true };
        await t.get(t.emptyTestPath(), { headers: headers });
        expect(t.response.body).toContain(ActiveSupportJSON.encode({ errors: {} }));
      });

      it("still includes actual errors when they exist", async () => {
        const t = integrationSession();

        const headers = { "X-Inertia": true };
        await t.post(t.redirectWithInertiaErrorsPath(), { headers: headers });
        await t.get(t.response.headers.get("Location")!, { headers: headers });
        expect(t.response.body).toContain(ActiveSupportJSON.encode({ errors: { uh: "oh" } }));
      });
    });

    describe("when always_include_errors_hash is false", () => {
      withInertiaConfig({ alwaysIncludeErrorsHash: false });
      it("does not include errors hash when no errors present", async () => {
        const t = integrationSession();

        const headers = { "X-Inertia": true };
        await t.get(t.emptyTestPath(), { headers: headers });
        expect(t.response.body).not.toContain('"errors"');
      });

      it("still includes actual errors when they exist", async () => {
        const t = integrationSession();

        const headers = { "X-Inertia": true };
        await t.post(t.redirectWithInertiaErrorsPath(), { headers: headers });
        await t.get(t.response.headers.get("Location")!, { headers: headers });
        expect(t.response.body).toContain(ActiveSupportJSON.encode({ errors: { uh: "oh" } }));
      });
    });

    describe("when always_include_errors_hash is nil (default)", () => {
      withInertiaConfig({ alwaysIncludeErrorsHash: null });
      it("shows deprecation warning and does not include empty errors hash", async () => {
        const t = integrationSession();

        const headers = { "X-Inertia": true };
        await expect(async () => {
          await t.get(t.emptyTestPath(), { headers: headers });
        }).toOutput(/To comply with the Inertia protocol/, "stderr");
        expect(t.response.body).not.toContain('"errors"');
      });

      it("still includes actual errors when they exist", async () => {
        const t = integrationSession();

        const headers = { "X-Inertia": true };
        await t.post(t.redirectWithInertiaErrorsPath(), { headers: headers });
        await t.get(t.response.headers.get("Location")!, { headers: headers });
        expect(t.response.body).toContain(ActiveSupportJSON.encode({ errors: { uh: "oh" } }));
      });
    });
  });

  describe("rendering errors across redirects", () => {
    afterEach(() => {
      InertiaRails.configure((c) => (c.version = null));
    });
    it("automatically renders errors in inertia", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaErrorsPath(), { headers: headers });
      expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
      expect(await t.session().get("inertia_errors")).toInclude({ uh: "oh" });
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      expect(t.response.body).toContain(ActiveSupportJSON.encode({ errors: { uh: "oh" } }));
      expect(await t.session().get("inertia_errors")).not.toBeTruthy();
    });

    it("accepts a non-hash error object", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await expect(async () => {
        await t.post(t.redirectWithNonHashInertiaErrorsPath(), { headers: headers });
      }).toOutput(
        /Object passed to `inertia: { errors: ... }` must respond to `to_hash`/,
        "stderr",
      );
      expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
      expect(await t.session().get("inertia_errors")).toBe("uh oh");
      await t.get(t.response.headers.get("Location")!, { headers: headers });
      expect(t.response.body).toContain(ActiveSupportJSON.encode({ errors: "uh oh" }));
      expect(await t.session().get("inertia_errors")).not.toBeTruthy();
    });

    it("keeps errors around when the post has a stale version", async () => {
      const t = integrationSession();
      const serverVersion = 1.0;
      InertiaRails.configure((c) => (c.version = serverVersion));
      const headers = { "X-Inertia": true, "X-Inertia-Version": serverVersion };
      await t.post(t.redirectWithInertiaErrorsPath(), { headers: headers });
      expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
      expect(await t.session().get("inertia_errors")).toInclude({ uh: "oh" });
      await t.get(t.emptyTestPath(), { headers: { ...headers, "X-Inertia-Version": "stale" } });
      expect(t.response.status).toBe(409);
      expect(await t.session().get("inertia_errors")).toInclude({ uh: "oh" });
      await t.get(t.emptyTestPath());
      expect(t.response.body).toContain(
        CGI.escapeHTML(ActiveSupportJSON.encode({ errors: { uh: "oh" } })),
      );
      expect(await t.session().get("inertia_errors")).not.toBeTruthy();
    });

    describe("with partial update", () => {
      it("keeps errors when partial inertia request redirects", async () => {
        const t = integrationSession();
        const serverVersion = 1.0;
        InertiaRails.configure((c) => (c.version = serverVersion));
        const headers = {
          "X-Inertia": true,
          "X-Inertia-Version": serverVersion,
          "X-Inertia-Partial-Component": "EmptyTestComponent",
          "X-Inertia-Partial-Data": "foo",
        };
        await t.post(t.redirectWithInertiaErrorsPath(), { headers: headers });
        expect(t.response.headers.get("Location")).toEqual(t.emptyTestUrl());
        expect(await t.session().get("inertia_errors")).toInclude({ uh: "oh" });
        await t.get(t.response.headers.get("Location")!, { headers: headers });
        expect(t.response.body).toContain(ActiveSupportJSON.encode({ errors: { uh: "oh" } }));
        expect(await t.session().get("inertia_errors")).not.toBeTruthy();
      });
    });
  });
});
