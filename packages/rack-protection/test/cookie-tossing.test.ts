import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";

import { CookieTossing } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::CookieTossing", () => {
  const describedClass = CookieTossing;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  describe("with default reaction", () => {
    beforeEach(() => {
      h.mockApp(null, {}, (builder) => {
        builder.use(CookieTossing);
        builder.run(DummyApp);
      });
    });

    it("accepts requests with a single session cookie", async () => {
      await h.get("/", {}, { HTTP_COOKIE: "rack.session=SESSION_TOKEN" });
      expect(h.lastResponse().isOk).toBeTruthy();
    });

    it("denies requests with duplicate session cookies", async () => {
      await h.get(
        "/",
        {},
        { HTTP_COOKIE: "rack.session=EVIL_SESSION_TOKEN; rack.session=SESSION_TOKEN" },
      );
      expect(h.lastResponse().isOk).toBeFalsy();
    });

    it("denies requests with sneaky encoded session cookies", async () => {
      await h.get(
        "/",
        {},
        { HTTP_COOKIE: "rack.session=EVIL_SESSION_TOKEN; rack.%73ession=SESSION_TOKEN" },
      );
      expect(h.lastResponse().isOk).toBeFalsy();
    });

    it("accepts requests after one with duplicate session cookies", async () => {
      await h.get(
        "/",
        {},
        { HTTP_COOKIE: "rack.session=EVIL_SESSION_TOKEN; rack.session=SESSION_TOKEN" },
      );
      expect(h.lastResponse().isOk).toBeFalsy();

      await h.get("/", {}, { HTTP_COOKIE: "rack.session=SESSION_TOKEN" });
      expect(h.lastResponse().isOk).toBeTruthy();
      expect(h.lastResponse().headers).not.toHaveKey("set-cookie");
    });

    it("adds the correct Set-Cookie header", async () => {
      await h.get(
        "/some/path",
        {},
        {
          HTTP_COOKIE:
            "rack.%73ession=EVIL_SESSION_TOKEN; rack.session=EVIL_SESSION_TOKEN; rack.session=SESSION_TOKEN",
        },
      );

      const cookieKey = "rack.%73ession";

      const expectedHeader =
        `${cookieKey}=; domain=example.org; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT
${cookieKey}=; domain=example.org; path=/some; expires=Thu, 01 Jan 1970 00:00:00 GMT
${cookieKey}=; domain=example.org; path=/some/path; expires=Thu, 01 Jan 1970 00:00:00 GMT
rack.session=; domain=example.org; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT
rack.session=; domain=example.org; path=/some; expires=Thu, 01 Jan 1970 00:00:00 GMT
rack.session=; domain=example.org; path=/some/path; expires=Thu, 01 Jan 1970 00:00:00 GMT`.split(
          "\n",
        );
      expect(h.lastResponse().headers["set-cookie"]).toEqual(expectedHeader);
    });
  });

  describe("with redirect reaction", () => {
    beforeEach(() => {
      h.mockApp(null, {}, (builder) => {
        builder.use(CookieTossing, { reaction: "redirect" });
        builder.run(DummyApp);
      });
    });

    it("redirects requests with duplicate session cookies", async () => {
      await h.get(
        "/",
        {},
        { HTTP_COOKIE: "rack.session=EVIL_SESSION_TOKEN; rack.session=SESSION_TOKEN" },
      );
      expect(h.lastResponse().isRedirect).toBeTruthy();
      expect(h.lastResponse().location).toBe("/");
    });

    it("redirects requests with sneaky encoded session cookies", async () => {
      await h.get(
        "/path",
        {},
        { HTTP_COOKIE: "rack.%73ession=EVIL_SESSION_TOKEN; rack.session=SESSION_TOKEN" },
      );
      expect(h.lastResponse().isRedirect).toBeTruthy();
      expect(h.lastResponse().location).toBe("/path");
    });
  });

  describe("with custom session key", () => {
    it("denies requests with duplicate session cookies", async () => {
      h.mockApp(null, {}, (builder) => {
        builder.use(CookieTossing, { sessionKey: "_session" });
        builder.run(DummyApp);
      });

      await h.get("/", {}, { HTTP_COOKIE: "_session=EVIL_SESSION_TOKEN; _session=SESSION_TOKEN" });
      expect(h.lastResponse().isOk).toBeFalsy();
    });
  });
});
