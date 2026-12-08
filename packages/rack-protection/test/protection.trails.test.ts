import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { describe, expect, it } from "vitest";

import {
  Base,
  ContentSecurityPolicy,
  HostAuthorization,
  HttpOrigin,
  IPSpoofing,
  JsonCsrf,
  StrictTransport,
  XSSHeader,
} from "../lib/index.js";

const ok = (): RackResponse => [200, { "content-type": "text/plain" }, ["ok"]];
const json = (): RackResponse => [200, { "content-type": "application/json" }, []];
const post = (env: RackEnv = {}): RackEnv => ({
  REQUEST_METHOD: "POST",
  HTTP_HOST: "example.org",
  SERVER_NAME: "example.org",
  SERVER_PORT: "80",
  "rack.url_scheme": "http",
  ...env,
});

describe("Rack::Protection (trails)", () => {
  it("awaits an async allow_if before reading it", async () => {
    const origin = { HTTP_ORIGIN: "http://malicious.com" };
    const denied = new HttpOrigin(ok, { allowIf: async () => false, logging: false });
    expect((await denied.call(post(origin)))[0]).toBe(403);
    const allowed = new HttpOrigin(ok, { allowIf: async () => true, logging: false });
    expect((await allowed.call(post(origin)))[0]).toBe(200);

    const host = new HostAuthorization(ok, {
      allowIf: async () => false,
      permittedHosts: ["allowed.org"],
      logging: false,
    });
    expect((await host.call(post()))[0]).toBe(403);

    const csrf = new JsonCsrf(json, { allowIf: async () => false, logging: false });
    const env = post({ REQUEST_METHOD: "GET", HTTP_REFERER: "http://evil.com" });
    expect((await csrf.call(env))[0]).toBe(403);
  });

  it("awaits an async reaction", async () => {
    class Custom extends HttpOrigin {
      async teapot(_env: RackEnv): Promise<RackResponse> {
        return [418, {}, []];
      }
    }
    const app = new Custom(ok, { reaction: "teapot" });
    expect((await app.call(post({ HTTP_ORIGIN: "http://malicious.com" })))[0]).toBe(418);
  });

  it("awaits an async instrumenter and an async body close", async () => {
    const instrumenter = { instrument: async () => Promise.reject(new Error("instrument")) };
    const origin = new HttpOrigin(ok, { instrumenter, logging: false });
    await expect(origin.call(post({ HTTP_ORIGIN: "http://malicious.com" }))).rejects.toThrow(
      "instrument",
    );

    const body = Object.assign([] as string[], {
      close: async () => Promise.reject(new Error("close")),
    });
    const csrf = new JsonCsrf(() => [200, { "content-type": "application/json" }, body], {
      logging: false,
    });
    const env = post({ REQUEST_METHOD: "GET", HTTP_REFERER: "http://evil.com" });
    await expect(csrf.call(env)).rejects.toThrow("close");
  });

  it("drops trailing empty fields of X-Forwarded-For", async () => {
    const app = new IPSpoofing(ok, { logging: false });
    const env = post({ HTTP_X_FORWARDED_FOR: "1.2.3.4,", HTTP_CLIENT_IP: "" });
    expect((await app.call(env))[0]).toBe(403);
  });

  it("raises NameError for a default_reaction naming no method", () => {
    class Misspelled extends Base {}
    expect(() => Misspelled.defaultReaction("denny")).toThrow(NameError);
    expect(() => Misspelled.defaultReaction("denny")).toThrow(/undefined method `denny' for class/);
    let error: unknown;
    try {
      Misspelled.defaultReaction("denny");
    } catch (e) {
      error = e;
    }
    expect((error as NameError).constantName).toBe("denny");
  });

  it("renders a nil option value as an empty string", async () => {
    const html = (): RackResponse => [200, { "content-type": "text/html" }, ["ok"]];
    const csp = new ContentSecurityPolicy(ok, { reportUri: undefined, sandbox: null });
    expect(csp.cspPolicy()).toBe("default-src 'self'; report-uri ; sandbox ");

    const hsts = new StrictTransport(html, { maxAge: null });
    expect(
      ((await hsts.call(post()))[1] as Record<string, string>)["strict-transport-security"],
    ).toBe("max-age=");

    const xss = new XSSHeader(html, { xssMode: undefined });
    expect(((await xss.call(post()))[1] as Record<string, string>)["x-xss-protection"]).toBe(
      "1; mode=",
    );
  });

  it("renders directive names as the gem does", () => {
    const csp = new ContentSecurityPolicy(ok, {
      requireSriFor: "script",
      frameAncestors: "'none'",
      upgradeInsecureRequests: true,
    });
    expect(csp.cspPolicy()).toBe(
      "default-src 'self'; frame-ancestors 'none'; require-sri_for script; upgrade-insecure-requests",
    );
  });
});
