import { beforeEach, describe, expect, it } from "vitest";
import { integrationSession, type Session } from "../test-helper.js";
import { isPresent } from "@blazetrails/activesupport";

describe("conditional GET variant split", () => {
  let t: Session;
  beforeEach(() => {
    t = integrationSession();
  });
  async function getEtag(path: string, headers: Record<string, unknown> = {}) {
    await t.get(path, { headers: headers });
    return t.response.headers.get("ETag");
  }

  describe("HTML vs Inertia JSON", () => {
    it("gives the two variants different ETags", async () => {
      const html = await getEtag(t.conditionalGetPath());
      const json = await getEtag(t.conditionalGetPath(), { "X-Inertia": "true" });
      expect(isPresent(html)).toBeTruthy();
      expect(isPresent(json)).toBeTruthy();
      expect(html).not.toEqual(json);
    });

    it("does not serve a wrong-variant 304", async () => {
      const html = await getEtag(t.conditionalGetPath());
      await t.get(t.conditionalGetPath(), {
        headers: { "X-Inertia": "true", "If-None-Match": html },
      });
      expect(t.response.status).toBe(200);
      expect(t.response.headers.get("X-Inertia")).toBe("true");
    });

    it("still 304s a matching Inertia conditional GET", async () => {
      const json = await getEtag(t.conditionalGetPath(), { "X-Inertia": "true" });
      await t.get(t.conditionalGetPath(), {
        headers: { "X-Inertia": "true", "If-None-Match": json },
      });
      expect(t.response.status).toBe(304);
    });

    it("leaves the plain (non-Inertia) conditional GET working unchanged", async () => {
      const html = await getEtag(t.conditionalGetPath());
      await t.get(t.conditionalGetPath(), { headers: { "If-None-Match": html } });
      expect(t.response.status).toBe(304);
    });

    it("keeps Vary: X-Inertia on the rendered 200 (existing renderer behavior)", async () => {
      await t.get(t.conditionalGetPath());
      expect(String(t.response.headers.get("Vary"))).toMatch(/\bX-Inertia\b/);
    });
  });

  describe("full visit vs partial reload (same URL, different body)", () => {
    it("gives a partial reload a different ETag than a full visit", async () => {
      const full = await getEtag(t.conditionalPartialPath(), { "X-Inertia": "true" });
      const partialHeaders = {
        "X-Inertia": "true",
        "X-Inertia-Partial-Data": "name",
        "X-Inertia-Partial-Component": "TestComponent",
      };
      const partial = await getEtag(t.conditionalPartialPath(), partialHeaders);
      expect(full).not.toEqual(partial);
    });

    it("does not serve the full-visit body to a partial conditional GET", async () => {
      const full = await getEtag(t.conditionalPartialPath(), { "X-Inertia": "true" });
      const partialHeaders = {
        "X-Inertia": "true",
        "X-Inertia-Partial-Data": "name",
        "X-Inertia-Partial-Component": "TestComponent",
      };
      await t.get(t.conditionalPartialPath(), {
        headers: { ...partialHeaders, "If-None-Match": full },
      });
      expect(t.response.status).toBe(200);
      expect(Object.keys(JSON.parse(t.response.body).props)).toEqual(["name"]);
    });

    it("still 304s a matching partial conditional GET", async () => {
      const partialHeaders = {
        "X-Inertia": "true",
        "X-Inertia-Partial-Data": "name",
        "X-Inertia-Partial-Component": "TestComponent",
      };
      const partial = await getEtag(t.conditionalPartialPath(), partialHeaders);
      await t.get(t.conditionalPartialPath(), {
        headers: { ...partialHeaders, "If-None-Match": partial },
      });
      expect(t.response.status).toBe(304);
    });
  });

  describe("body-affecting protocol headers beyond partial reloads", () => {
    it("gives a resetting partial reload a different ETag than a plain one", async () => {
      const partialHeaders = {
        "X-Inertia": "true",
        "X-Inertia-Partial-Data": "name",
        "X-Inertia-Partial-Component": "TestComponent",
      };
      const plain = await getEtag(t.conditionalPartialPath(), partialHeaders);
      const reset = await getEtag(t.conditionalPartialPath(), {
        ...partialHeaders,
        "X-Inertia-Reset": "name",
      });
      expect(plain).not.toEqual(reset);
    });

    it("gives a request skipping once props a different ETag than a full visit", async () => {
      const full = await getEtag(t.conditionalGetPath(), { "X-Inertia": "true" });
      const exceptOnce = await getEtag(t.conditionalGetPath(), {
        "X-Inertia": "true",
        "X-Inertia-Except-Once-Props": "name",
      });
      expect(full).not.toEqual(exceptOnce);
    });
  });

  describe("other conditional-GET forms", () => {
    it("splits variants for strong_etag too", async () => {
      const html = await getEtag(t.conditionalStrongPath());
      const json = await getEtag(t.conditionalStrongPath(), { "X-Inertia": "true" });
      expect(html).not.toEqual(json);
      await t.get(t.conditionalStrongPath(), {
        headers: { "X-Inertia": "true", "If-None-Match": html },
      });
      expect(t.response.status).toBe(200);
    });

    it("splits variants for stale? block form", async () => {
      const html = await getEtag(t.conditionalStalePath());
      const json = await getEtag(t.conditionalStalePath(), { "X-Inertia": "true" });
      expect(html).not.toEqual(json);
      await t.get(t.conditionalStalePath(), {
        headers: { "X-Inertia": "true", "If-None-Match": html },
      });
      expect(t.response.status).toBe(200);
    });
  });

  describe("known limitation: last_modified-only conditional GET", () => {
    it("wrong-serves a 304 across variants", async () => {
      await t.get(t.conditionalLastModifiedPath());
      const lastModified = t.response.headers.get("Last-Modified");
      await t.get(t.conditionalLastModifiedPath(), {
        headers: { "X-Inertia": "true", "If-Modified-Since": lastModified },
      });
      expect(t.response.status).toBe(304);
    });
  });
});
