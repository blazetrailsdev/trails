import { describe, expect, it } from "vitest";

import { Pagy } from "../../../lib/index.js";
import type { Options } from "../../../lib/index.js";
import { useTestCase } from "../../helpers/models.js";

describe("Pagy::Request Specs", () => {
  useTestCase();

  const defaultOptions = (): Options => ({ pageKey: "page", limitKey: "limit" });
  const rackReq = () => ({
    baseUrl: "http://rack.com",
    path: "/bar",
    GET: { a: "1" },
    POST: { b: "2" },
    cookies: { pagy: "stored_cookie" },
  });
  class MockRack {
    baseUrl = "http://rack.com";
    path = "/bar";
    GET = rackReq().GET;
    POST = rackReq().POST;
    cookies = rackReq().cookies;
  }

  describe("initialization", () => {
    it("handles Hash request", () => {
      const reqHash = {
        baseUrl: "http://example.com",
        path: "/foo",
        params: { a: 1 },
        cookie: "cookie",
      };
      const request = new Pagy.Request({ ...defaultOptions(), request: reqHash });

      expect(request.baseUrl).toBe("http://example.com");
      expect(request.path).toBe("/foo");
      expect(request.params).toEqual({ a: 1 });
      expect(request.cookie).toBe("cookie");
    });

    it("handles Rack-like request", () => {
      const request = new Pagy.Request({ ...defaultOptions(), request: new MockRack() });

      expect(request.baseUrl).toBe("http://rack.com");
      expect(request.path).toBe("/bar");
      expect(request.params).toEqual({ a: "1", b: "2" });
      expect(request.cookie).toBe("stored_cookie");
    });

    it("freezes the request and params", () => {
      const request = new Pagy.Request({ ...defaultOptions(), request: new MockRack() });

      expect(Object.isFrozen(request)).toBeTruthy();
      expect(Object.isFrozen(request.params)).toBeTruthy();
    });
  });

  describe("#resolve_page", () => {
    it("returns 1 by default when missing", () => {
      const req = new Pagy.Request({ ...defaultOptions(), request: { params: {} } });
      expect(req.resolvePage()).toBe(1);
    });

    it("returns 1 when page is empty string", () => {
      const req = new Pagy.Request({ ...defaultOptions(), request: { params: { page: "" } } });
      expect(req.resolvePage()).toBe(1);
    });

    it("returns 1 when page is 0", () => {
      const req = new Pagy.Request({ ...defaultOptions(), request: { params: { page: "0" } } });
      expect(req.resolvePage()).toBe(1);
    });

    it("extracts page from flat params", () => {
      const req = new Pagy.Request({ ...defaultOptions(), request: { params: { page: "5" } } });
      expect(req.resolvePage()).toBe(5);
    });

    it("extracts page from nested params (root_key)", () => {
      const opts = {
        ...defaultOptions(),
        rootKey: "search",
        request: { params: { search: { page: "10" } } },
      };
      const req = new Pagy.Request(opts);
      expect(req.resolvePage()).toBe(10);
    });

    it("drops a non-Hash root_key param (e.g. ?page=2 with the jsonapi root_key)", () => {
      for (const value of ["2", ["2"]]) {
        const opts = {
          ...defaultOptions(),
          rootKey: "page",
          request: { params: { page: value, a: "1" } },
        };
        const req = new Pagy.Request(opts);
        expect(req.params).toEqual({ a: "1" });
        expect(Object.isFrozen(req.params)).toBeTruthy();
        expect(req.resolvePage()).toBe(1);
      }
    });

    it("resolves the page of a specific page_key", () => {
      const req = new Pagy.Request({
        ...defaultOptions(),
        request: { params: { page: "5", year_page: "2" } },
      });
      expect(req.resolvePage("year_page")).toBe(2);
    });

    it("returns raw value if force_integer is false", () => {
      const req = new Pagy.Request({ ...defaultOptions(), request: { params: { page: "5" } } });
      expect(req.resolvePage({ forceInteger: false })).toBe("5");
    });

    it("returns nil if missing and force_integer is false", () => {
      const req = new Pagy.Request({ ...defaultOptions(), request: { params: {} } });
      expect(req.resolvePage({ forceInteger: false })).toBeNull();
    });
    it("returns nil if empty and force_integer is false", () => {
      const req = new Pagy.Request({ ...defaultOptions(), request: { params: { page: "" } } });
      expect(req.resolvePage({ forceInteger: false })).toBeNull();
    });
  });

  describe("#resolve_limit", () => {
    it("returns default limit when client_limit is not set", () => {
      const req = new Pagy.Request({
        ...defaultOptions(),
        limit: 25,
        request: { params: { limit: "100" } },
      });
      expect(req.resolveLimit()).toBe(25);
    });

    describe("with client_limit", () => {
      const makeOpts = (): Options & { request: { params: Record<string, unknown> } } => ({
        ...defaultOptions(),
        clientLimit: 50,
        request: { params: {} },
      });

      it("returns params limit if within max", () => {
        const opts = makeOpts();
        opts.request.params = { limit: "30" };
        const req = new Pagy.Request(opts);
        expect(req.resolveLimit()).toBe(30);
      });

      it("clamps params limit to max", () => {
        const opts = makeOpts();
        opts.request.params = { limit: "100" };
        const req = new Pagy.Request(opts);
        expect(req.resolveLimit()).toBe(50);
      });

      it("extracts limit from nested params", () => {
        const opts = makeOpts();
        opts.rootKey = "search";
        opts.request.params = { search: { limit: 40 } };
        const req = new Pagy.Request(opts);
        expect(req.resolveLimit()).toBe(40);
      });

      it("returns options limit if params limit is negative", () => {
        const opts = makeOpts();
        opts.limit = 20;
        opts.request.params = { limit: "-5" };
        const req = new Pagy.Request(opts);
        expect(req.resolveLimit()).toBe(20);
      });

      it("ignores a non-Hash root_key param", () => {
        const opts = makeOpts();
        opts.rootKey = "search";
        opts.request.params = { search: "foo", limit: "30" };
        const req = new Pagy.Request(opts);
        expect(req.resolveLimit()).toBe(30);
      });

      it("returns options limit if params missing", () => {
        const opts = makeOpts();
        opts.limit = 20;
        const req = new Pagy.Request(opts);
        expect(req.resolveLimit()).toBe(20);
      });
    });
  });
});
