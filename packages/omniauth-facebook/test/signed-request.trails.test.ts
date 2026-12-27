import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { describe, expect, it } from "vitest";
import { SignedRequest, UnknownSignatureAlgorithmError } from "../lib/omniauth-facebook.js";
import { signedRequest } from "./support/signed-request-helpers.js";

const SECRET = "53cr3tz";
const payload = { algorithm: "HMAC-SHA256", code: "m4c0d3z", user_id: "1" };

describe("OmniAuth::Facebook::SignedRequest", () => {
  it("is in the OmniAuth::Facebook module, beside the gem's VERSION", () => {
    expect(constGet(Object, "OmniAuth::Facebook")).toEqual({ SignedRequest, VERSION: "11.0.0" });
  });

  it("answers null for a payload changed after signing", () => {
    const [signature] = signedRequest(payload, SECRET).split(".");
    const [, forged] = signedRequest({ ...payload, user_id: "2" }, SECRET).split(".");
    expect(SignedRequest.parse(`${signature}.${forged}`, SECRET)).toBeNull();
  });

  it("answers null for a payload signed with another secret, or not signed", () => {
    expect(SignedRequest.parse(signedRequest(payload, "other"), SECRET)).toBeNull();
    const [, encodedPayload] = signedRequest(payload, SECRET).split(".");
    expect(SignedRequest.parse(`.${encodedPayload}`, SECRET)).toBeNull();
  });

  it("answers null for an empty value", () => {
    expect(SignedRequest.parse("", SECRET)).toBeNull();
    expect(SignedRequest.parse(".", SECRET)).toBeNull();
  });

  it.each([
    ["HMAC-SHA1", "unknown algorithm: HMAC-SHA1"],
    ["hmac-sha256", "unknown algorithm: hmac-sha256"],
    [null, "unknown algorithm: "],
    [undefined, "unknown algorithm: "],
  ])("refuses the algorithm %s, even with a valid signature", (algorithm, message) => {
    const parse = () =>
      SignedRequest.parse(signedRequest({ ...payload, algorithm }, SECRET), SECRET);
    expect(parse).toThrow(UnknownSignatureAlgorithmError);
    expect(parse).toThrow(new RegExp(`^${message}$`));
  });

  it("raises an error that a bare rescue does not catch", () => {
    const error = new UnknownSignatureAlgorithmError("");
    expect(error).toBeInstanceOf(NotImplementedError);
    expect(error).not.toBeInstanceOf(StandardError);
  });

  it("decodes a payload of every length, URL-safe characters included", () => {
    for (let n = 0; n < 8; n++) {
      const long = { ...payload, note: "?>~é".repeat(n) + "x".repeat(n) };
      expect(SignedRequest.parse(signedRequest(long, SECRET), SECRET)).toEqual(long);
    }
  });
});
