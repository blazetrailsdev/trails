import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";

import { XSSHeader } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::XSSHeader", () => {
  const describedClass = XSSHeader;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  it("should set the X-XSS-Protection", async () => {
    expect(
      (await h.get("/", {}, { wants: "text/html;charset=utf-8" })).headers["x-xss-protection"],
    ).toBe("1; mode=block");
  });

  it("should set the X-XSS-Protection for XHTML", async () => {
    expect(
      (await h.get("/", {}, { wants: "application/xhtml+xml" })).headers["x-xss-protection"],
    ).toBe("1; mode=block");
  });

  it("should not set the X-XSS-Protection for other content types", async () => {
    expect(
      (await h.get("/", {}, { wants: "application/foo" })).headers["x-xss-protection"],
    ).toBeNil();
  });

  it("should allow changing the protection mode", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(XSSHeader, { xssMode: "foo" });
      builder.run(DummyApp);
    });

    expect((await h.get("/", {}, { wants: "application/xhtml" })).headers["x-xss-protection"]).toBe(
      "1; mode=foo",
    );
  });

  it("should not override the header if already set", async () => {
    h.mockApp(h.withHeaders({ "x-xss-protection": "0" }));
    expect((await h.get("/", {}, { wants: "text/html" })).headers["x-xss-protection"]).toBe("0");
  });

  it("should set the X-Content-Type-Options", async () => {
    expect((await h.get("/", {}, { wants: "text/html" })).headers["x-content-type-options"]).toBe(
      "nosniff",
    );
  });

  it("should set the X-Content-Type-Options for other content types", async () => {
    expect(
      (await h.get("/", {}, { wants: "application/foo" })).headers["x-content-type-options"],
    ).toBe("nosniff");
  });

  it("should allow changing the nosniff-mode off", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(XSSHeader, { nosniff: false });
      builder.run(DummyApp);
    });

    expect((await h.get("/")).headers["x-content-type-options"]).toBeNil();
  });

  it("should not override the header if already set X-Content-Type-Options", async () => {
    h.mockApp(h.withHeaders({ "x-content-type-options": "sniff" }));
    expect((await h.get("/", {}, { wants: "text/html" })).headers["x-content-type-options"]).toBe(
      "sniff",
    );
  });
});
