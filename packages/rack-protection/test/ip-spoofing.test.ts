import { beforeEach, describe, expect, it } from "vitest";

import { IPSpoofing } from "../lib/index.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::IPSpoofing", () => {
  const describedClass = IPSpoofing;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  it("accepts requests without X-Forward-For header", async () => {
    await h.get("/", {}, { HTTP_CLIENT_IP: "1.2.3.4", HTTP_X_REAL_IP: "4.3.2.1" });
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("accepts requests with proper X-Forward-For header", async () => {
    await h.get(
      "/",
      {},
      { HTTP_CLIENT_IP: "1.2.3.4", HTTP_X_FORWARDED_FOR: "192.168.1.20, 1.2.3.4, 127.0.0.1" },
    );
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("denies requests where the client spoofs X-Forward-For but not the IP", async () => {
    await h.get("/", {}, { HTTP_CLIENT_IP: "1.2.3.4", HTTP_X_FORWARDED_FOR: "1.2.3.5" });
    expect(h.lastResponse().isOk).toBeFalsy();
  });

  it("denies requests where the client spoofs the IP but not X-Forward-For", async () => {
    await h.get(
      "/",
      {},
      { HTTP_CLIENT_IP: "1.2.3.5", HTTP_X_FORWARDED_FOR: "192.168.1.20, 1.2.3.4, 127.0.0.1" },
    );
    expect(h.lastResponse().isOk).toBeFalsy();
  });

  it("denies requests where IP and X-Forward-For are spoofed but not X-Real-IP", async () => {
    await h.get(
      "/",
      {},
      { HTTP_CLIENT_IP: "1.2.3.5", HTTP_X_FORWARDED_FOR: "1.2.3.5", HTTP_X_REAL_IP: "1.2.3.4" },
    );
    expect(h.lastResponse().isOk).toBeFalsy();
  });
});
