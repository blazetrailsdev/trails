import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AttrMissing } from "../../lib/attr-required.js";
import {
  ExpiredToken,
  IdToken,
  InvalidAudience,
  InvalidIssuer,
  InvalidNonce,
} from "../../lib/openid-connect/id-token.js";
import { signUnchecked } from "../strategy-test-case.js";

type Params = Record<string, unknown>;

const NOW = 1_800_000_000;

describe("OpenIDConnect::ResponseObject::IdToken", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW * 1000 + 500 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const expected = { issuer: "https://op.test", clientId: "client", nonce: "n" };
  const claims = (overrides: Params = {}): Params => ({
    iss: "https://op.test",
    sub: "1",
    aud: "client",
    exp: NOW + 1,
    iat: NOW,
    nonce: "n",
    ...overrides,
  });
  const verify = (overrides: Params = {}, expectations: Params = {}) =>
    new IdToken(claims(overrides)).verifyBang({ ...expected, ...expectations });

  it("requires a claim that is blank in a signed token", () => {
    const secret = "s".repeat(32);
    for (const name of ["exp", "iat"]) {
      const jwt = signUnchecked(claims({ [name]: "" }), secret);
      expect(() => IdToken.decode(jwt, secret)).toThrow(new AttrMissing(`'${name}' required.`));
    }
  });

  it("requires iss, sub, aud, exp and iat", () => {
    for (const name of ["iss", "sub", "aud", "exp", "iat"]) {
      expect(() => new IdToken(claims({ [name]: undefined }))).toThrow(
        new AttrMissing(`'${name}' required.`),
      );
    }
    expect(() => new IdToken(claims({ sub: "", iat: null }))).toThrow("'sub', 'iat' required.");
  });

  it("accepts a token that matches", () => {
    expect(verify()).toBe(true);
    expect(verify({ aud: ["other", "client"] })).toBe(true);
    expect(verify({ exp: String(NOW + 1) })).toBe(true);
    expect(verify({ nonce: undefined }, { nonce: null })).toBe(true);
    expect(verify({ aud: "api" }, { audience: "api" })).toBe(true);
  });

  it("rejects a token that has expired, or expires this second", () => {
    for (const exp of [NOW - 1, NOW, "soon", -1, {}]) {
      expect(() => verify({ exp })).toThrow(new ExpiredToken("Invalid ID token: Expired token"));
    }
  });

  it("rejects another issuer", () => {
    for (const iss of [
      "https://op.test/",
      "https://OP.test",
      "https://op.test:443",
      ["https://op.test"],
    ]) {
      expect(() => verify({ iss })).toThrow(
        new InvalidIssuer("Invalid ID token: Issuer does not match"),
      );
    }
  });

  it("rejects another nonce, and one on only one side", () => {
    const error = new InvalidNonce("Invalid ID Token: Nonce does not match");
    expect(() => verify({ nonce: "N" })).toThrow(error);
    expect(() => verify({ nonce: undefined })).toThrow(error);
    expect(() => verify({}, { nonce: null })).toThrow(error);
  });

  it("rejects another audience", () => {
    const error = new InvalidAudience("Invalid ID token: Audience does not match");
    for (const aud of ["clients", "clien", ["other"], { client: true }]) {
      expect(() => verify({ aud })).toThrow(error);
    }
    expect(() => verify({}, { audience: "api" })).toThrow(error);
  });

  it("checks expiry, issuer, nonce and audience in that order", () => {
    const wrong: Params = { exp: NOW, iss: "x", nonce: "x", aud: "x" };
    for (const [name, error] of [
      ["exp", ExpiredToken],
      ["iss", InvalidIssuer],
      ["nonce", InvalidNonce],
      ["aud", InvalidAudience],
    ] as const) {
      expect(() => verify(wrong)).toThrow(error);
      delete wrong[name];
    }
  });

  it("does not check azp, nbf or a future iat, as the gem does not", () => {
    expect(
      verify({ azp: "other", aud: ["client", "other"], nbf: NOW + 1000, iat: NOW + 1000 }),
    ).toBe(true);
  });
});
