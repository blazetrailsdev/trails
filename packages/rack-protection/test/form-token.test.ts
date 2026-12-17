import { Base64 } from "@blazetrails/ruby-compat/base64";
import { beforeEach, describe, expect, it } from "vitest";

import { FormToken } from "../lib/index.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::FormToken", () => {
  const describedClass = FormToken;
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

  it("accepts ajax requests without a valid token", async () => {
    expect((await h.post("/", {}, { HTTP_X_REQUESTED_WITH: "XMLHttpRequest" })).isOk).toBeTruthy();
  });
});
