import { beforeEach, describe, expect, it } from "vitest";

import { StrictTransport } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::StrictTransport", () => {
  const describedClass = StrictTransport;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  it("should set the Strict-Transport-Security header", async () => {
    expect(
      (await h.get("/", {}, { wants: "text/html" })).headers["strict-transport-security"],
    ).toBe("max-age=31536000");
  });

  it("should allow changing the max-age option", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(StrictTransport, { maxAge: 16_070_400 });
      builder.run(DummyApp);
    });

    expect(
      (await h.get("/", {}, { wants: "text/html" })).headers["strict-transport-security"],
    ).toBe("max-age=16070400");
  });

  it("should allow switching on the include_subdomains option", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(StrictTransport, { includeSubdomains: true });
      builder.run(DummyApp);
    });

    expect(
      (await h.get("/", {}, { wants: "text/html" })).headers["strict-transport-security"],
    ).toBe("max-age=31536000; includeSubDomains");
  });

  it("should allow switching on the preload option", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(StrictTransport, { preload: true });
      builder.run(DummyApp);
    });

    expect(
      (await h.get("/", {}, { wants: "text/html" })).headers["strict-transport-security"],
    ).toBe("max-age=31536000; preload");
  });

  it("should allow switching on all the options", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(StrictTransport, { preload: true, includeSubdomains: true });
      builder.run(DummyApp);
    });

    expect(
      (await h.get("/", {}, { wants: "text/html" })).headers["strict-transport-security"],
    ).toBe("max-age=31536000; includeSubDomains; preload");
  });
});
