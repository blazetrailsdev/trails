import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { beforeEach, describe, expect, it } from "vitest";

import { JsonCsrf, Protection } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::JsonCsrf", () => {
  const describedClass = JsonCsrf;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  const DummyAppWithBody = {
    _body: null as (string[] & { close(): void; isClosed(): boolean | undefined }) | null,

    body() {
      return (this._body ??= (() => {
        let closed: boolean | undefined;
        return Object.assign(["ok"], {
          close() {
            closed = true;
          },
          isClosed() {
            return closed;
          },
        });
      })());
    },

    call(env: RackEnv): RackResponse {
      DummyApp.lastEnv = env;
      return [200, { "content-type": "application/json" }, DummyAppWithBody.body()];
    },
  };

  describe("json response", () => {
    beforeEach(() => {
      h.mockApp((_e: RackEnv) => [200, { "content-type": "application/json" }, []]);
    });

    it("denies get requests with json responses with a remote referrer", async () => {
      expect((await h.get("/", {}, { HTTP_REFERER: "http://evil.com" })).isOk).toBeFalsy();
    });

    it("closes the body returned by the app if it denies the get request", async () => {
      h.mockApp(DummyAppWithBody);

      await h.get("/", {}, { HTTP_REFERER: "http://evil.com" });

      expect(DummyAppWithBody.body().isClosed()).toBeTruthy();
    });

    it("accepts requests with json responses with a remote referrer when allow_if is true", async () => {
      h.mockApp(null, {}, (builder) => {
        builder.use(JsonCsrf, {
          allowIf: (env: RackEnv) => env["HTTP_REFERER"] === "http://good.com",
        });
        builder.run((_e: RackEnv) => [200, { "content-type": "application/json" }, []]);
      });

      expect((await h.get("/", {}, { HTTP_REFERER: "http://good.com" })).isOk).toBeTruthy();
    });

    it("accepts requests with json responses with a remote referrer when there's an origin header set", async () => {
      expect(
        (await h.get("/", {}, { HTTP_REFERER: "http://good.com", HTTP_ORIGIN: "http://good.com" }))
          .isOk,
      ).toBeTruthy();
    });

    it("accepts requests with json responses with a remote referrer when there's an x-origin header set", async () => {
      expect(
        (
          await h.get(
            "/",
            {},
            { HTTP_REFERER: "http://good.com", HTTP_X_ORIGIN: "http://good.com" },
          )
        ).isOk,
      ).toBeTruthy();
    });

    it("accepts get requests with json responses with a local referrer", async () => {
      expect((await h.get("/", {}, { HTTP_REFERER: "/" })).isOk).toBeTruthy();
    });

    it("accepts get requests with json responses with no referrer", async () => {
      expect((await h.get("/", {})).isOk).toBeTruthy();
    });

    it("denies get requests with json responses with no referrer from a cross-site browser context", async () => {
      expect((await h.get("/", {}, { HTTP_SEC_FETCH_SITE: "cross-site" })).isOk).toBeFalsy();
    });

    it("accepts XHR requests", async () => {
      expect(
        (
          await h.get(
            "/",
            {},
            { HTTP_REFERER: "http://evil.com", HTTP_X_REQUESTED_WITH: "XMLHttpRequest" },
          )
        ).isOk,
      ).toBeTruthy();
    });
  });

  describe("not json response", () => {
    it("accepts get requests with 304 headers", async () => {
      h.mockApp((_e: RackEnv) => [304, {}, []]);
      expect((await h.get("/", {})).status).toBe(304);
    });
  });

  describe("with drop_session as default reaction", () => {
    it("still denies", async () => {
      h.mockApp(null, {}, (builder) => {
        builder.use(Protection, { reaction: "dropSession" });
        builder.run((_e: RackEnv) => [200, { "content-type": "application/json" }, []]);
      });

      const session = { foo: "bar" };
      await h.get("/", {}, { HTTP_REFERER: "http://evil.com", "rack.session": session });
      expect(h.lastResponse().isOk).toBeFalsy();
    });
  });
});
