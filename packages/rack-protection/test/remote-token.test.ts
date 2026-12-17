import { Base64 } from "@blazetrails/ruby-compat/base64";
import { beforeEach, describe, expect, it } from "vitest";

import { RemoteToken } from "../lib/index.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::RemoteToken", () => {
  const describedClass = RemoteToken;
  let h: SpecHelpers;
  let memo: { token?: string; maskedToken?: string; session?: Record<string, unknown> };
  const token = () => (memo.token ??= describedClass.randomToken());
  const maskedToken = async () => (memo.maskedToken ??= await describedClass.token(session()));
  const badToken = () => Base64.strictEncode64("badtoken");
  const session = () => (memo.session ??= { csrf: token() });

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
    memo = {};
  });

  anyRackApplication(() => h);

  it("accepts post requests with no referrer", async () => {
    expect((await h.post("/")).isOk).toBeTruthy();
  });

  it("denies post requests with no referrer and no token from a cross-site browser context", async () => {
    expect((await h.post("/", {}, { HTTP_SEC_FETCH_SITE: "cross-site" })).isOk).toBeFalsy();
  });

  it("accepts post requests with a local referrer", async () => {
    expect((await h.post("/", {}, { HTTP_REFERER: "/" })).isOk).toBeTruthy();
  });

  it("denies post requests with a remote referrer and no token", async () => {
    await h.post("/", {}, { HTTP_REFERER: "http://example.com/foo", HTTP_HOST: "example.org" });
    expect(h.lastResponse().isOk).toBeFalsy();
  });

  it("accepts post requests with a remote referrer and correct X-CSRF-Token header", async () => {
    await h.post(
      "/",
      {},
      {
        HTTP_REFERER: "http://example.com/foo",
        HTTP_HOST: "example.org",
        "rack.session": session(),
        HTTP_X_CSRF_TOKEN: token(),
      },
    );
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("accepts post requests with a remote referrer and masked X-CSRF-Token header", async () => {
    await h.post(
      "/",
      {},
      {
        HTTP_REFERER: "http://example.com/foo",
        HTTP_HOST: "example.org",
        "rack.session": session(),
        HTTP_X_CSRF_TOKEN: await maskedToken(),
      },
    );
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("denies post requests with a remote referrer and wrong X-CSRF-Token header", async () => {
    await h.post(
      "/",
      {},
      {
        HTTP_REFERER: "http://example.com/foo",
        HTTP_HOST: "example.org",
        "rack.session": session(),
        HTTP_X_CSRF_TOKEN: badToken(),
      },
    );
    expect(h.lastResponse().isOk).toBeFalsy();
  });

  it("accepts post form requests with a remote referrer and correct authenticity_token field", async () => {
    await h.post(
      "/",
      { authenticity_token: token() },
      {
        HTTP_REFERER: "http://example.com/foo",
        HTTP_HOST: "example.org",
        "rack.session": session(),
      },
    );
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("accepts post form requests with a remote referrer and masked authenticity_token field", async () => {
    await h.post(
      "/",
      { authenticity_token: await maskedToken() },
      {
        HTTP_REFERER: "http://example.com/foo",
        HTTP_HOST: "example.org",
        "rack.session": session(),
      },
    );
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("denies post form requests with a remote referrer and wrong authenticity_token field", async () => {
    await h.post(
      "/",
      { authenticity_token: badToken() },
      {
        HTTP_REFERER: "http://example.com/foo",
        HTTP_HOST: "example.org",
        "rack.session": session(),
      },
    );
    expect(h.lastResponse().isOk).toBeFalsy();
  });
});
