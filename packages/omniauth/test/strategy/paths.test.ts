import type {} from "@blazetrails/vitest-matchers";
import { Request } from "@blazetrails/rack";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OmniAuth } from "../../lib/omniauth.js";
import { ExampleStrategy } from "../helper.js";

type Env = Record<string, unknown>;

describe("paths", () => {
  const app = (_env: Env) => [200, {}, ["ok"]];

  beforeEach(() => {
    OmniAuth.config().testMode = true;
  });

  afterEach(() => {
    OmniAuth.config().testMode = false;
    vi.restoreAllMocks();
  });

  function rackEnv(path: string, props: Env = {}): Env {
    return {
      REQUEST_METHOD: "GET",
      PATH_INFO: path,
      "rack.session": {},
      "rack.input": new StringIO(""),
      ...props,
    };
  }

  async function strategyAfter(
    path: string,
    options: Env = {},
    props: Env = {},
  ): Promise<ExampleStrategy> {
    const strategy = new ExampleStrategy(app, options);
    await strategy.call(rackEnv(path, props));
    return strategy;
  }

  function hostEnv(props: Env = {}): Env {
    return { "rack.url_scheme": "http", SERVER_NAME: "my.host.net", SERVER_PORT: "80", ...props };
  }

  describe("with a request_path lambda", () => {
    const options = { requestPath: (env: Env) => env["PATH_INFO"] === "/login" };

    it("is on the request path when the lambda returns true for the env", async () => {
      expect((await strategyAfter("/login", options)).isOnRequestPath()).toBe(true);
    });

    it("is not on the request path when the lambda returns false for the env", async () => {
      expect((await strategyAfter("/elsewhere", options)).isOnRequestPath()).toBe(false);
    });

    it("uses the default request path", async () => {
      expect((await strategyAfter("/elsewhere", options)).requestPath()).toBe("/auth/test");
    });
  });

  it("uses a String subclass request_path as given", async () => {
    const path = "/custom/login";
    expect((await strategyAfter("/elsewhere", { requestPath: path })).requestPath()).toBe(path);
  });

  describe("callback_path", () => {
    it("uses a string request_path when there is no callback_path", async () => {
      expect(
        (await strategyAfter("/elsewhere", { requestPath: "/custom/login" })).callbackPath(),
      ).toBe("/custom/login");
    });

    it("passes the env to a request_path lambda that returns a string", async () => {
      const options = { requestPath: (env: Env) => `${env["SCRIPT_NAME"] as string}/login` };
      expect(
        (await strategyAfter("/elsewhere", options, { SCRIPT_NAME: "/sub" })).callbackPath(),
      ).toBe("/sub/login");
    });

    it("uses a String subclass returned by a request_path lambda", async () => {
      const path = "/custom/callback";
      expect(
        (await strategyAfter("/elsewhere", { requestPath: (_env: Env) => path })).callbackPath(),
      ).toBe(path);
    });

    it("uses a String subclass callback_path as given", async () => {
      const path = "/custom/callback";
      expect((await strategyAfter("/elsewhere", { callbackPath: path })).callbackPath()).toBe(path);
    });

    it("ignores a callback_path that is neither a string nor callable", async () => {
      expect((await strategyAfter("/elsewhere", { callbackPath: 1 })).callbackPath()).toBe(
        "/auth/test/callback",
      );
    });

    it("uses the default when a callback_path lambda returns false for the env", async () => {
      const options = { callbackPath: (env: Env) => env["PATH_INFO"] === "/done" };
      expect((await strategyAfter("/elsewhere", options)).callbackPath()).toBe(
        "/auth/test/callback",
      );
    });

    it("uses the downcased current path when a callback_path lambda returns true", async () => {
      const options = { callbackPath: (env: Env) => env["PATH_INFO"] === "/Auth/Done/" };
      expect((await strategyAfter("/Auth/Done/", options)).callbackPath()).toBe("/auth/done");
    });
  });

  describe("with repeated slashes in the request path", () => {
    it("collapses them in the current path", async () => {
      expect((await strategyAfter("//auth//test///callback//")).currentPath()).toBe(
        "/auth/test/callback",
      );
    });

    it("is on the request path", async () => {
      expect((await strategyAfter("//auth/test")).isOnRequestPath()).toBeTruthy();
    });

    it("is on the callback path", async () => {
      expect((await strategyAfter("/auth//test/callback")).isOnCallbackPath()).toBeTruthy();
    });
  });

  it("is on a callback path that itself ends in a format extension", async () => {
    expect(
      (
        await strategyAfter("/auth/test/done.html", { callbackPath: "/auth/test/done.html" })
      ).isOnCallbackPath(),
    ).toBeTruthy();
  });

  describe("setup_path", () => {
    it("uses the setup_path option when there is one", () => {
      expect(new ExampleStrategy(app, { setupPath: "/custom/setup" }).setupPath()).toBe(
        "/custom/setup",
      );
    });

    it("defaults to the setup path under the path prefix", () => {
      expect(new ExampleStrategy(app).setupPath()).toBe("/auth/test/setup");
    });
  });

  describe("script_name", () => {
    it("is an empty string before a request", () => {
      expect(new ExampleStrategy(app).scriptName()).toBe("");
    });

    it("is an empty string when the env has no SCRIPT_NAME", async () => {
      expect((await strategyAfter("/elsewhere")).scriptName()).toBe("");
    });
  });

  describe("full_host from the request", () => {
    async function fullHostFor(props: Env): Promise<string> {
      return (await strategyAfter("/whatever", {}, hostEnv(props))).fullHost();
    }

    it("drops the query string", async () => {
      expect(await fullHostFor({ QUERY_STRING: "a=b&c=d" })).toBe("http://my.host.net");
    });

    it("drops everything after the first question mark", async () => {
      expect(await fullHostFor({ QUERY_STRING: "a?b" })).toBe("http://my.host.net");
    });

    it("drops a trailing question mark in the path", async () => {
      expect(await fullHostFor({ PATH_INFO: "/whatever?" })).toBe("http://my.host.net");
    });

    it("is an empty string when the request URL is not absolute", async () => {
      expect(await fullHostFor({ "rack.url_scheme": "a#b" })).toBe("");
    });

    it("switches to https when only rack.url_scheme says the request is SSL", async () => {
      expect(
        await fullHostFor({ "rack.url_scheme": "https", HTTP_X_FORWARDED_PROTO: "http" }),
      ).toBe("https://my.host.net");
    });

    describe("outside a Rack call, with a stubbed request", () => {
      function fullHostWithStubbedRequest(props: Env): string {
        const strategy = new ExampleStrategy(app);
        vi.spyOn(strategy, "request").mockReturnValue(
          new Request(rackEnv("/whatever", hostEnv(props))),
        );
        return strategy.fullHost();
      }

      it("uses the request scheme", () => {
        expect(fullHostWithStubbedRequest({})).toBe("http://my.host.net");
      });

      it("switches to https when the request is SSL", () => {
        expect(fullHostWithStubbedRequest({ HTTPS: "on", SERVER_PORT: "443" })).toBe(
          "https://my.host.net",
        );
      });

      it("switches to https when a proxy forwarded HTTPS", () => {
        expect(fullHostWithStubbedRequest({ HTTP_X_FORWARDED_PROTO: "https,http" })).toStartWith(
          "https://my.host.net",
        );
      });
    });
  });
});
