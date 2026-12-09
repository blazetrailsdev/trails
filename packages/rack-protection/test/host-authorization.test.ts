import { MockRequest, type MockResponse, type RackEnv } from "@blazetrails/rack";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { beforeEach, describe, expect, it } from "vitest";

import { HostAuthorization } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

type Headers = Record<string, string>;

describe("Rack::Protection::HostAuthorization", () => {
  const describedClass = HostAuthorization;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  function assertResponse({
    outcome,
    headers,
    lastResponse,
  }: {
    outcome: "allowed" | "stopped";
    headers: Headers;
    lastResponse: MockResponse;
  }): void {
    const failMessage =
      `Expected outcome '${outcome}' for headers '${rbInspect(headers)}' ` +
      `last_response.status '${lastResponse.status}'`;

    switch (outcome) {
      case "allowed":
        expect(lastResponse.isOk, failMessage).toBeTruthy();
        break;
      case "stopped":
        expect(lastResponse.status, failMessage).toBe(403);
        expect(lastResponse.body, failMessage).toBe("Host not permitted");
        break;
    }
  }

  describe("when subdomains under .test and .example.com are permitted", () => {
    const requests = (): Headers[] => [
      { HTTP_HOST: "foo.test" },
      { HTTP_HOST: "example.com" },
      { HTTP_HOST: "foo.example.com" },
      { HTTP_HOST: "foo.bar.example.com" },
      { HTTP_HOST: "foo.test", HTTP_X_FORWARDED_HOST: "bar.baz.example.com" },
      { HTTP_HOST: "foo.test", HTTP_X_FORWARDED_HOST: "bar.test, baz.test" },
      { HTTP_HOST: "foo.test", HTTP_FORWARDED: `host="baz.test"` },
      { HTTP_HOST: "foo.test", HTTP_FORWARDED: `host="baz.test" host="baz.example.com"` },
    ];

    for (const headers of requests()) {
      it(`allows the request with headers '${rbInspect(headers)}'`, async () => {
        const permittedHosts = [".test", ".example.com"];
        h.mockApp(null, {}, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: permittedHosts });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);
        assertResponse({ outcome: "allowed", headers: headers, lastResponse: h.lastResponse() });
      });
    }
  });

  describe("when hosts under 'allowed.org' are permitted", () => {
    const badRequests = (): [Headers, boolean][] => [
      [{ HTTP_HOST: ".allowed.org" }, true],
      [{ HTTP_HOST: "attacker.com#x.allowed.org" }, false],
      [{ HTTP_HOST: "notallowed.org" }, true],
      [{ HTTP_HOST: "evil-allowed.org" }, true],
      [{ HTTP_HOST: "foo.notallowed.org" }, true],
      [{ HTTP_HOST: "foo.allowed.org", HTTP_X_FORWARDED_HOST: "notallowed.org" }, true],
      [{ HTTP_HOST: "foo.allowed.org", HTTP_FORWARDED: "host=notallowed.org" }, true],
    ];

    for (const [headers, lint] of badRequests()) {
      it(`stops the request with headers '${rbInspect(headers)}'`, async () => {
        const permittedHosts = [".allowed.org"];
        h.mockApp(null, { lint: lint }, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: permittedHosts });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);
        assertResponse({ outcome: "stopped", headers: headers, lastResponse: h.lastResponse() });
      });
    }
  });

  describe("requests with bogus values in headers", () => {
    const requests = (allowedHost: string): Headers[] => [
      { HTTP_HOST: "::1" },
      { HTTP_HOST: "[0]" },
      { HTTP_HOST: allowedHost, HTTP_X_FORWARDED_HOST: "[0]" },
      { HTTP_HOST: allowedHost, HTTP_FORWARDED: "host=::1" },
      { HTTP_HOST: allowedHost, HTTP_FORWARDED: "host=[0]" },
      { HTTP_HOST: allowedHost, HTTP_FORWARDED: 'host="::1"' },
      { HTTP_HOST: allowedHost, HTTP_FORWARDED: 'host="[0]"' },
    ];

    for (const headers of requests("allowed.org")) {
      it(`stops the request with headers '${rbInspect(headers)}'`, async () => {
        const permittedHosts = [new IPAddr("0.0.0.0/0"), new IPAddr("::/0"), "allowed.org"];
        h.mockApp(null, { lint: false }, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: permittedHosts });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);
        assertResponse({ outcome: "stopped", headers: headers, lastResponse: h.lastResponse() });
      });
    }
  });

  describe("when permitted hosts include IPAddr instance for 0.0.0.0/0", () => {
    const goodRequests = (): Headers[] => [
      { HTTP_HOST: "127.0.0.1" },
      { HTTP_HOST: "127.0.0.1:3000" },
      { HTTP_HOST: "127.0.0.1", HTTP_X_FORWARDED_HOST: "127.0.0.1" },
      { HTTP_HOST: "127.0.0.1:3000", HTTP_X_FORWARDED_HOST: "127.0.0.1:3000" },
      { HTTP_HOST: "127.0.0.1", HTTP_X_FORWARDED_HOST: "example.com, 127.0.0.1" },
      { HTTP_HOST: "127.0.0.1:3000", HTTP_X_FORWARDED_HOST: "example.com, 127.0.0.1:3000" },
      { HTTP_HOST: "127.0.0.1", HTTP_FORWARDED: "host=127.0.0.1" },
      { HTTP_HOST: "127.0.0.1", HTTP_FORWARDED: "host=example.com; host=127.0.0.1" },
      { HTTP_HOST: "127.0.0.1:3000", HTTP_FORWARDED: "host=example.com; host=127.0.0.1:3000" },
    ];

    for (const headers of goodRequests()) {
      it(`allows the request with headers '${rbInspect(headers)}'`, async () => {
        const permittedHosts = [new IPAddr("0.0.0.0/0")];
        h.mockApp(null, {}, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: permittedHosts });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);

        assertResponse({ outcome: "allowed", headers: headers, lastResponse: h.lastResponse() });
      });
    }
  });

  describe("when permitted hosts include IPAddr instance for ::/0", () => {
    const goodRequests = (): Headers[] => [
      { HTTP_HOST: "[::1]" },
      { HTTP_HOST: "[::1]:3000" },
      { HTTP_HOST: "[::1]", HTTP_X_FORWARDED_HOST: "::1" },
      { HTTP_HOST: "[::1]", HTTP_X_FORWARDED_HOST: "[::1]" },
      { HTTP_HOST: "[::1]:3000", HTTP_X_FORWARDED_HOST: "[::1]:3000" },
      { HTTP_HOST: "[::1]", HTTP_X_FORWARDED_HOST: "example.com, [::1]" },
      { HTTP_HOST: "[::1]:3000", HTTP_X_FORWARDED_HOST: "example.com, [::1]:3000" },
      { HTTP_HOST: "[::1]", HTTP_FORWARDED: "host=[::1]" },
      { HTTP_HOST: "[::1]", HTTP_FORWARDED: "host=example.com; host=[::1]" },
      { HTTP_HOST: "[::1]:3000", HTTP_FORWARDED: "host=example.com; host=[::1]:3000" },
    ];

    for (const headers of goodRequests()) {
      it(`allows the request with headers '${rbInspect(headers)}'`, async () => {
        const permittedHosts = [new IPAddr("::/0")];
        h.mockApp(null, {}, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: permittedHosts });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);

        assertResponse({ outcome: "allowed", headers: headers, lastResponse: h.lastResponse() });
      });
    }
  });

  describe("when permitted hosts include IPAddr instance for 192.168.0.1/32", () => {
    const badRequests = (): Headers[] => [
      { HTTP_HOST: "127.0.0.1" },
      { HTTP_HOST: "127.0.0.1:3000" },
      { HTTP_HOST: "example.com" },
      { HTTP_HOST: "192.168.0.1", HTTP_X_FORWARDED_HOST: "127.0.0.1" },
      { HTTP_HOST: "192.168.0.1:3000", HTTP_X_FORWARDED_HOST: "127.0.0.1:3000" },
      { HTTP_HOST: "192.168.0.1", HTTP_X_FORWARDED_HOST: "example.com" },
      { HTTP_HOST: "192.168.0.1", HTTP_X_FORWARDED_HOST: "example.com, 127.0.0.1" },
      { HTTP_HOST: "192.168.0.1:3000", HTTP_X_FORWARDED_HOST: "example.com, 127.0.0.1:3000" },
      { HTTP_HOST: "192.168.0.1", HTTP_FORWARDED: "host=127.0.0.1" },
      { HTTP_HOST: "192.168.0.1", HTTP_FORWARDED: "host=example.com" },
      { HTTP_HOST: "192.168.0.1", HTTP_FORWARDED: "host=example.com; host=127.0.0.1" },
      { HTTP_HOST: "192.168.0.1:3000", HTTP_FORWARDED: "host=example.com; host=127.0.0.1:3000" },
    ];

    for (const headers of badRequests()) {
      it(`stops the request with headers '${rbInspect(headers)}'`, async () => {
        const permittedHosts = [new IPAddr("192.168.0.1")];
        h.mockApp(null, {}, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: permittedHosts });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);

        assertResponse({ outcome: "stopped", headers: headers, lastResponse: h.lastResponse() });
      });
    }
  });

  describe("when the permitted hosts are ['allowed.org']", () => {
    const goodRequests = (allowedHost: string): Headers[] => [
      { HTTP_HOST: allowedHost },
      { HTTP_HOST: `${allowedHost}:3000` },
      { HTTP_HOST: allowedHost, HTTP_X_FORWARDED_HOST: allowedHost },
      { HTTP_HOST: allowedHost, HTTP_X_FORWARDED_HOST: `example.com, ${allowedHost}` },
      { HTTP_HOST: allowedHost, HTTP_FORWARDED: `host=${allowedHost}` },
      { HTTP_HOST: allowedHost, HTTP_FORWARDED: `host=example.com; host=${allowedHost}` },
    ];

    for (const headers of goodRequests("allowed.org")) {
      it(`allows the request with headers '${rbInspect(headers)}'`, async () => {
        const permittedHosts = ["allowed.org"];
        h.mockApp(null, {}, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: permittedHosts });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);

        assertResponse({ outcome: "allowed", headers: headers, lastResponse: h.lastResponse() });
      });
    }

    const badRequests = (allowedHost: string, badHost: string): [Headers, boolean][] => [
      [{ HTTP_HOST: badHost }, true],
      [{ HTTP_HOST: `${badHost}#${allowedHost}` }, false],
      [{ HTTP_HOST: allowedHost, HTTP_X_FORWARDED_HOST: badHost }, true],
      [{ HTTP_HOST: allowedHost, HTTP_X_FORWARDED_HOST: `${allowedHost}, ${badHost}` }, true],
      [{ HTTP_HOST: allowedHost, HTTP_FORWARDED: `host=${badHost}` }, true],
      [{ HTTP_HOST: allowedHost, HTTP_FORWARDED: `host=${allowedHost}; host=${badHost}` }, true],
      [{ HTTP_HOST: allowedHost, HTTP_X_FORWARDED_HOST: badHost }, true],
      [{ HTTP_HOST: allowedHost, HTTP_FORWARDED: `host=${badHost}` }, true],
      [{ HTTP_HOST: allowedHost, HTTP_FORWARDED: `host=".${allowedHost}"` }, true],
      [{ HTTP_HOST: allowedHost, HTTP_FORWARDED: `host="foo.${allowedHost}"` }, true],
      [{ HTTP_HOST: badHost, HTTP_X_FORWARDED_HOST: allowedHost }, true],
      [{ HTTP_HOST: badHost, HTTP_FORWARDED: `host=${allowedHost}` }, true],
    ];

    for (const [headers, lint] of badRequests("allowed.org", "bad.org")) {
      it(`stops the request with headers '${rbInspect(headers)}'`, async () => {
        const permittedHosts = ["allowed.org"];
        h.mockApp(null, { lint: lint }, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: permittedHosts });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);

        assertResponse({ outcome: "stopped", headers: headers, lastResponse: h.lastResponse() });
      });
    }
  });

  it("has debug logging", async () => {
    const io = new StringIO();
    const logger = new Logger(io);
    logger.level = Logger.DEBUG;
    const allowedHost = "allowed.org";
    h.mockApp(null, {}, (builder) => {
      builder.use(HostAuthorization, { logger: logger, permittedHosts: [allowedHost] });
      builder.run(DummyApp);
    });

    await h.get("/");

    expect(io.string()).toMatch(
      new RegExp(`Rack::Protection::HostAuthorization.+${regexpEscape(allowedHost)}`),
    );
  });

  it("accepts requests for unrecognized hosts when allow_if is true", async () => {
    const allowedHost = "allowed.org";
    const badHost = "bad.org";
    h.mockApp(null, {}, (builder) => {
      builder.use(HostAuthorization, {
        allowIf: (_env: RackEnv) => true,
        permittedHosts: [allowedHost],
      });
      builder.run(DummyApp);
    });

    await h.get("/", {}, { HTTP_HOST: badHost });

    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("allows the response for blocked requests to be customized", async () => {
    const allowedHost = "allowed.org";
    const badHost = "bad.org";
    const message = "Unrecognized host";
    h.mockApp(null, {}, (builder) => {
      builder.use(HostAuthorization, {
        message: message,
        status: 406,
        permittedHosts: [allowedHost],
      });
      builder.run(DummyApp);
    });

    await h.get("/", {}, { HTTP_HOST: badHost });

    expect(h.lastResponse().status).toBe(406);
    expect(h.lastResponse().body).toBe(message);
  });

  describe("when HTTP_HOST is not present in the environment", () => {
    it("stops the request", async () => {
      const app = h.mockApp(null, {}, (builder) => {
        builder.use(HostAuthorization, { permittedHosts: [".tld"] });
        builder.run(DummyApp);
      });

      const headers = { HTTP_X_FORWARDED_HOST: "foo.tld" };
      const request = new MockRequest(app as never);
      const response = await request.get("/", headers);

      expect(response.status).toBe(403);
      expect(response.body).toBe("Host not permitted");
    });
  });

  describe("when the header value is upcased but the permitted host not", () => {
    const testCases = (hostInRequest: string): Headers[] => [
      { HTTP_HOST: hostInRequest },
      { HTTP_HOST: hostInRequest, HTTP_X_FORWARDED_HOST: hostInRequest },
      { HTTP_HOST: hostInRequest, HTTP_FORWARDED: `host=${hostInRequest}` },
    ];

    for (const headers of testCases("allowed.org".toUpperCase())) {
      it(`allows the request with headers '${rbInspect(headers)}'`, async () => {
        h.mockApp(null, {}, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: ["allowed.org"] });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);

        expect(h.lastResponse().isOk).toBeTruthy();
      });
    }
  });

  describe("when the permitted host is upcased but the header value is not", () => {
    const testCases = (hostInRequest: string): Headers[] => [
      { HTTP_HOST: hostInRequest },
      { HTTP_HOST: hostInRequest, HTTP_X_FORWARDED_HOST: hostInRequest },
      { HTTP_HOST: hostInRequest, HTTP_FORWARDED: `host=${hostInRequest}` },
    ];

    for (const headers of testCases("allowed.org")) {
      it(`allows the request with headers '${rbInspect(headers)}'`, async () => {
        h.mockApp(null, {}, (builder) => {
          builder.use(HostAuthorization, { permittedHosts: ["allowed.org".toUpperCase()] });
          builder.run(DummyApp);
        });

        await h.get("/", {}, headers);

        expect(h.lastResponse().isOk).toBeTruthy();
      });
    }
  });
});
