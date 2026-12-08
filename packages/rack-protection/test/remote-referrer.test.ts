import { beforeEach, describe, expect, it } from "vitest";

import { RemoteReferrer } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::RemoteReferrer", () => {
  const describedClass = RemoteReferrer;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  it("accepts post requests with no referrer", async () => {
    expect((await h.post("/")).isOk).toBeTruthy();
  });

  it("does not accept post requests with no referrer if allow_empty_referrer is false", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(RemoteReferrer, { allowEmptyReferrer: false });
      builder.run(DummyApp);
    });
    expect((await h.post("/")).isOk).toBeFalsy();
  });

  it("should allow post request with a relative referrer", async () => {
    expect((await h.post("/", {}, { HTTP_REFERER: "/" })).isOk).toBeTruthy();
  });

  it("accepts post requests with the same host in the referrer", async () => {
    await h.post("/", {}, { HTTP_REFERER: "http://example.com/foo", HTTP_HOST: "example.com" });
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("denies post requests with a remote referrer", async () => {
    await h.post("/", {}, { HTTP_REFERER: "http://example.com/foo", HTTP_HOST: "example.org" });
    expect(h.lastResponse().isOk).toBeFalsy();
  });
});
