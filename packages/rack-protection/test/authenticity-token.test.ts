import type { RackEnv } from "@blazetrails/rack";
import { Config } from "@blazetrails/rack";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { block as blockArg } from "@blazetrails/ruby-compat/hash";
import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthenticityToken } from "../lib/index.js";
import { DummyApp } from "./support/dummy-app.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::AuthenticityToken", () => {
  const describedClass = AuthenticityToken;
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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  anyRackApplication(() => h);

  it("denies post requests without any token", async () => {
    expect((await h.post("/")).isOk).toBeFalsy();
  });

  it("accepts post requests with correct X-CSRF-Token header", async () => {
    await h.post("/", {}, { "rack.session": session(), HTTP_X_CSRF_TOKEN: token() });
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("accepts post requests with masked X-CSRF-Token header", async () => {
    await h.post("/", {}, { "rack.session": session(), HTTP_X_CSRF_TOKEN: await maskedToken() });
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("denies post requests with wrong X-CSRF-Token header", async () => {
    await h.post("/", {}, { "rack.session": session(), HTTP_X_CSRF_TOKEN: badToken() });
    expect(h.lastResponse().isOk).toBeFalsy();
  });

  it("accepts post form requests with correct authenticity_token field", async () => {
    await h.post("/", { authenticity_token: token() }, { "rack.session": session() });
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("accepts post form requests with masked authenticity_token field", async () => {
    await h.post("/", { authenticity_token: await maskedToken() }, { "rack.session": session() });
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("denies post form requests with wrong authenticity_token field", async () => {
    await h.post("/", { authenticity_token: badToken() }, { "rack.session": session() });
    expect(h.lastResponse().isOk).toBeFalsy();
  });

  it("accepts post form requests with a valid per form token", async () => {
    const token = await AuthenticityToken.token(session(), { path: "/foo" });
    await h.post("/foo", { authenticity_token: token }, { "rack.session": session() });
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("denies post form requests with an invalid per form token", async () => {
    const token = await AuthenticityToken.token(session(), { path: "/foo" });
    await h.post("/bar", { authenticity_token: token }, { "rack.session": session() });
    expect(h.lastResponse().isOk).toBeFalsy();
  });

  it("prevents ajax requests without a valid token", async () => {
    expect((await h.post("/", {}, { HTTP_X_REQUESTED_WITH: "XMLHttpRequest" })).isOk).toBeFalsy();
  });

  it("allows for a custom authenticity token param", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(AuthenticityToken, { authenticityParam: "csrf_param" });
      builder.run((_e: RackEnv) => [200, { "content-type": "text/plain" }, ["hi"]]);
    });

    await h.post("/", { csrf_param: token() }, { "rack.session": { csrf: token() } });
    expect(h.lastResponse().isOk).toBeTruthy();
  });

  it("sets a new csrf token for the session in env, even after a 'safe' request", async () => {
    await h.get("/", {}, {});
    expect((h.env()["rack.session"] as Record<string, unknown>).csrf).not.toBeNil();
  });

  it("allows for a custom token session key", async () => {
    h.mockApp(null, {}, (builder) => {
      builder.use(
        Config,
        blockArg((e: RackEnv) => {
          e["rack.session"] ||= {};
        }),
      );
      builder.use(AuthenticityToken, { key: "_csrf" });
      builder.run(DummyApp);
    });

    await h.get("/");
    expect((h.env()["rack.session"] as Record<string, unknown>)._csrf).not.toBeNil();
  });

  describe(".token", () => {
    it("returns a unique masked version of the authenticity token", async () => {
      expect(await AuthenticityToken.token(session())).not.toBe(await maskedToken());
    });

    it("sets a session authenticity token if one does not exist", async () => {
      const session: Record<string, unknown> = {};
      const masked = await maskedToken();
      vi.spyOn(AuthenticityToken, "randomToken").mockReturnValue(token());
      vi.spyOn(
        AuthenticityToken.prototype as unknown as { maskToken(): string },
        "maskToken",
      ).mockReturnValue(masked);
      await AuthenticityToken.token(session);
      expect(session.csrf).toBe(token());
    });
  });

  describe(".random_token", () => {
    it("generates a base64 encoded 32 character string", () => {
      expect(Base64.urlsafeDecode64(token()).length).toBe(32);
    });
  });
});
