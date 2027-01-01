import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seconds } from "@blazetrails/activesupport";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import "../spec-helper.js";
import { Devise } from "../../lib/webauthn.js";

const TwoFactorToken = Devise.Webauthn.TwoFactorToken!;

describe("Devise::Webauthn::TwoFactorToken", () => {
  let token: string;

  beforeEach(() => {
    token = TwoFactorToken.generate({ id: 1 }, { scope: "account", rememberMe: true });
  });

  afterEach(() => {
    travelBack();
  });

  it("reads back the resource id and remember me", () => {
    expect(TwoFactorToken.read(token, { scope: "account" })).toInclude({
      id: 1,
      remember_me: true,
    });
  });

  it("does not expose the payload", () => {
    const decoded = token
      .split("--")
      .map((part) => new TextDecoder("latin1").decode(Base64.strictDecode64(part)))
      .join("");

    expect(decoded).not.toContain("remember_me");
  });

  it("returns nil for another scope", () => {
    expect(TwoFactorToken.read(token, { scope: "admin" })).toBeNull();
  });

  it("returns nil after it expires", () => {
    travelTo(TwoFactorToken.expiresIn.fromNow().plus(seconds(1)));

    expect(TwoFactorToken.read(token, { scope: "account" })).toBeNull();
  });

  it("returns nil for a tampered token", () => {
    expect(TwoFactorToken.read(`${token}x`, { scope: "account" })).toBeNull();
  });

  it("returns nil when the token is missing", () => {
    expect(TwoFactorToken.read(null, { scope: "account" })).toBeNull();
  });
});
