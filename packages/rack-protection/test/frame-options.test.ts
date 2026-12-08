import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";

import { FrameOptions } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::FrameOptions", () => {
  const describedClass = FrameOptions;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  it("should set the X-Frame-Options", async () => {
    expect((await h.get("/", {}, { wants: "text/html" })).headers["x-frame-options"]).toBe(
      "SAMEORIGIN",
    );
  });

  it("should not set the X-Frame-Options for other content types", async () => {
    expect((await h.get("/", {}, { wants: "text/foo" })).headers["x-frame-options"]).toBeNil();
  });

  it("should allow changing the protection mode", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(FrameOptions, { frameOptions: ":deny" });
      builder.run(DummyApp);
    });

    expect((await h.get("/", {}, { wants: "text/html" })).headers["x-frame-options"]).toBe("DENY");
  });

  it("should allow changing the protection mode to a string", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(FrameOptions, { frameOptions: "ALLOW-FROM foo" });
      builder.run(DummyApp);
    });

    expect((await h.get("/", {}, { wants: "text/html" })).headers["x-frame-options"]).toBe(
      "ALLOW-FROM foo",
    );
  });

  it("should not override the header if already set", async () => {
    h.mockApp(h.withHeaders({ "x-frame-options": "allow" }));
    expect((await h.get("/", {}, { wants: "text/html" })).headers["x-frame-options"]).toBe("allow");
  });
});
