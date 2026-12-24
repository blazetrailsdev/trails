import type { RackEnv } from "@blazetrails/rack";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { rbInspect, toS } from "@blazetrails/ruby-compat/object";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Base, Protection } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection", () => {
  const describedClass = Protection;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  it("passes on options", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(Protection, {
        track: ["HTTP_FOO"],
        use: ["sessionHijacking"],
        except: ["remoteToken"],
      });
      builder.run((_e: RackEnv) => [200, { "content-type": "text/plain" }, ["hi"]]);
    });

    const session = { foo: "bar" };
    await h.get("/", {}, { "rack.session": session, HTTP_ACCEPT_ENCODING: "a" });
    await h.get("/", {}, { "rack.session": session, HTTP_ACCEPT_ENCODING: "b" });
    expect(session.foo).toBe("bar");

    await h.get("/", {}, { "rack.session": session, HTTP_FOO: "BAR" });
    expect(session).toBeEmpty();
  });

  it("passes errors through if :reaction => :report is used", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(Protection, { reaction: "report" });
      builder.run((e: RackEnv) => [
        200,
        { "content-type": "text/plain" },
        [toS(e["protection.failed"])],
      ]);
    });

    const session = { foo: "bar" };
    await h.post("/", {}, { "rack.session": session, HTTP_ORIGIN: "http://malicious.com" });
    expect(h.lastResponse().isOk).toBeTruthy();
    expect(h.body()).toBe("true");
  });

  describe("#react", () => {
    it("prevents attacks and warns about it", async () => {
      const io = new StringIO();
      h.mockApp(null, {}, (builder) => {
        builder.use(Protection, { logger: new Logger(io) });
        builder.run(DummyApp);
      });
      await h.post("/", {}, { "rack.session": {}, HTTP_ORIGIN: "http://malicious.com" });
      expect(io.string()).toMatch(/prevented.*Origin/);
    });

    it("reports attacks if reaction is to report", async () => {
      const io = new StringIO();
      h.mockApp(null, {}, (builder) => {
        builder.use(Protection, { reaction: "report", logger: new Logger(io) });
        builder.run(DummyApp);
      });
      await h.post("/", {}, { "rack.session": {}, HTTP_ORIGIN: "http://malicious.com" });
      expect(io.string()).toMatch(/reported.*Origin/);
      expect(io.string()).not.toMatch(/prevented.*Origin/);
    });

    it("drops the session and warns if reaction is to drop_session", async () => {
      const io = new StringIO();
      h.mockApp(null, {}, (builder) => {
        builder.use(Protection, { reaction: "dropSession", logger: new Logger(io) });
        builder.run(DummyApp);
      });
      const session = { foo: "bar" };
      await h.post("/", {}, { "rack.session": session, HTTP_ORIGIN: "http://malicious.com" });
      expect(io.string()).toMatch(/session dropped by Rack::Protection::HttpOrigin/);
      expect(session).not.toHaveKey("foo");
    });

    it("passes errors to reaction method if specified", async () => {
      const io = new StringIO();
      rbModDefineMethod(Base, "special", (...args: unknown[]) => io.append(rbInspect(args)));
      h.mockApp(null, {}, (builder) => {
        builder.use(Protection, { reaction: "special", logger: new Logger(io) });
        builder.run(DummyApp);
      });
      await h.post("/", {}, { "rack.session": {}, HTTP_ORIGIN: "http://malicious.com" });
      expect(io.string()).toMatch(/HTTP_ORIGIN.*malicious.com/);
      expect(io.string()).not.toMatch(/reported|prevented/);
    });
  });

  describe("#html?", () => {
    describe("given an appropriate content-type header", () => {
      const subject = () => new Base(null).isHtml({ "content-type": "text/html" });
      it("is expected to be_truthy", () => {
        expect(subject()).toBeTruthy();
      });
    });

    describe("given an appropriate content-type header of text/xml", () => {
      const subject = () => new Base(null).isHtml({ "content-type": "text/xml" });
      it("is expected to be_truthy", () => {
        expect(subject()).toBeTruthy();
      });
    });

    describe("given an appropriate content-type header of application/xml", () => {
      const subject = () => new Base(null).isHtml({ "content-type": "application/xml" });
      it("is expected to be_truthy", () => {
        expect(subject()).toBeTruthy();
      });
    });

    describe("given an inappropriate content-type header", () => {
      const subject = () => new Base(null).isHtml({ "content-type": "image/gif" });
      it("is expected to be_falsey", () => {
        expect(subject()).toBeFalsy();
      });
    });

    describe("given no content-type header", () => {
      const subject = () => new Base(null).isHtml({});
      it("is expected to be_falsey", () => {
        expect(subject()).toBeFalsy();
      });
    });
  });

  describe("#instrument", () => {
    const env = () => ({ "rack.protection.attack": "base" });
    const instrumenter = { instrument: vi.fn() };

    beforeEach(() => {
      instrumenter.instrument.mockClear();
    });

    describe("with an instrumenter specified", () => {
      const app = () => new Base(null, { instrumenter: instrumenter });

      it("expect(instrumenter).to receive(:instrument).with('rack.protection', env)", () => {
        const e = env();
        app().instrument(e);
        expect(instrumenter.instrument).toHaveBeenCalledWith("rack.protection", e);
      });
    });

    describe("with no instrumenter specified", () => {
      const app = () => new Base(null);

      it("expect(instrumenter).not_to receive(:instrument)", () => {
        app().instrument(env());
        expect(instrumenter.instrument).not.toHaveBeenCalled();
      });
    });
  });

  describe("new", () => {
    it("should allow disable session protection", async () => {
      h.mockApp(null, {}, (builder) => {
        builder.use(Protection, { withoutSession: true });
        builder.run(DummyApp);
      });

      const session = { foo: "bar" };
      await h.get("/", {}, { "rack.session": session, HTTP_USER_AGENT: "a" });
      await h.get("/", {}, { "rack.session": session, HTTP_USER_AGENT: "b" });
      expect(session.foo).toBe("bar");
    });

    it("should allow disable CSRF protection", async () => {
      h.mockApp(null, {}, (builder) => {
        builder.use(Protection, { withoutSession: true });
        builder.run(DummyApp);
      });

      await h.post("/", {}, { HTTP_REFERER: "http://example.com/foo", HTTP_HOST: "example.org" });
      expect(h.lastResponse().isOk).toBeTruthy();
    });

    it("evaluates allow_if against the path after traversal cleanup", async () => {
      h.mockApp(null, {}, (builder) => {
        builder.use(Protection, {
          use: ["authenticityToken"],
          allowIf: (env: RackEnv) => (env["PATH_INFO"] as string).startsWith("/api/external/"),
        });
        builder.run(DummyApp);
      });

      await h.post("/api/external/hook", {}, { "rack.session": {} });
      expect(h.lastResponse().isOk).toBeTruthy();

      await h.post("/api/external/%2e%2e/secret", {}, { "rack.session": {} });
      expect(h.lastResponse().isForbidden).toBeTruthy();
    });

    it("sets response headers on requests rejected by other protections", async () => {
      h.mockApp(null, {}, (builder) => {
        builder.use(Protection, {
          use: ["authenticityToken", "referrerPolicy", "strictTransport"],
        });
        builder.run(DummyApp);
      });

      await h.post("/", {}, { "rack.session": {} });
      expect(h.lastResponse().isForbidden).toBeTruthy();
      expect(h.lastResponse().headers["strict-transport-security"]).toBe("max-age=31536000");
      expect(h.lastResponse().headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    });
  });
});
