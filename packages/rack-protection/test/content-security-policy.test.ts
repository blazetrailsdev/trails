import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";

import { ContentSecurityPolicy } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::ContentSecurityPolicy", () => {
  const describedClass = ContentSecurityPolicy;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  it("should set the Content Security Policy", async () => {
    expect((await h.get("/", {}, { wants: "text/html" })).headers["content-security-policy"]).toBe(
      "default-src 'self'",
    );
  });

  it("should not set the Content Security Policy for other content types", async () => {
    const headers = (await h.get("/", {}, { wants: "text/foo" })).headers;
    expect(headers["content-security-policy"]).toBeNil();
    expect(headers["content-security-policy-report-only"]).toBeNil();
  });

  it("should allow changing the protection settings", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(ContentSecurityPolicy, {
        defaultSrc: "none",
        scriptSrc: "https://cdn.mybank.net",
        styleSrc: "https://cdn.mybank.net",
        imgSrc: "https://cdn.mybank.net",
        connectSrc: "https://api.mybank.com",
        frameSrc: "self",
        fontSrc: "https://cdn.mybank.net",
        objectSrc: "https://cdn.mybank.net",
        mediaSrc: "https://cdn.mybank.net",
        reportUri: "/my_amazing_csp_report_parser",
        sandbox: "allow-scripts",
      });

      builder.run(DummyApp);
    });

    const headers = (await h.get("/", {}, { wants: "text/html" })).headers;
    expect(headers["content-security-policy"]).toBe(
      "connect-src https://api.mybank.com; default-src none; font-src https://cdn.mybank.net; frame-src self; img-src https://cdn.mybank.net; media-src https://cdn.mybank.net; object-src https://cdn.mybank.net; report-uri /my_amazing_csp_report_parser; sandbox allow-scripts; script-src https://cdn.mybank.net; style-src https://cdn.mybank.net",
    );
    expect(headers["content-security-policy-report-only"]).toBeNil();
  });

  it("should allow setting CSP3 no arg directives", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(ContentSecurityPolicy, {
        blockAllMixedContent: true,
        disownOpener: true,
        upgradeInsecureRequests: true,
      });

      builder.run(DummyApp);
    });

    const headers = (await h.get("/", {}, { wants: "text/html" })).headers;
    expect(headers["content-security-policy"]).toBe(
      "block-all-mixed-content; default-src 'self'; disown-opener; upgrade-insecure-requests",
    );
  });

  it("should ignore CSP3 no arg directives unless they are set to true", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(ContentSecurityPolicy, {
        blockAllMixedContent: false,
        disownOpener: "false",
        upgradeInsecureRequests: "foo",
      });

      builder.run(DummyApp);
    });

    const headers = (await h.get("/", {}, { wants: "text/html" })).headers;
    expect(headers["content-security-policy"]).toBe("default-src 'self'");
  });

  it("should allow changing report only", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(ContentSecurityPolicy, {
        reportUri: "/my_amazing_csp_report_parser",
        reportOnly: true,
      });
      builder.run(DummyApp);
    });

    const headers = (await h.get("/", {}, { wants: "text/html" })).headers;
    expect(headers["content-security-policy"]).toBeNil();
    expect(headers["content-security-policy-report-only"]).toBe(
      "default-src 'self'; report-uri /my_amazing_csp_report_parser",
    );
  });

  it("should not override the header if already set", async () => {
    h.mockApp(h.withHeaders({ "content-security-policy": "default-src: none" }));
    expect((await h.get("/", {}, { wants: "text/html" })).headers["content-security-policy"]).toBe(
      "default-src: none",
    );
  });
});
