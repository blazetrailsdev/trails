import { JWT } from "@blazetrails/jwt";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { JWTToken } from "../../../lib/omniauth-auth0.js";

describe("OmniAuth::Auth0::JWTToken", () => {
  const key = OpenSSL.PKey.RSA.generate(2048);
  const claims = (token: JWTToken) =>
    JWT.decode(token.jwtToken(), key.publicKey, true, { algorithm: "RS256" })[0] as Record<
      string,
      unknown
    >;

  it("joins the token endpoint to the domain with one slash", () => {
    expect(claims(new JWTToken("id", "https://a.example/", key)).aud).toBe(
      "https://a.example/oauth/token",
    );
    expect(claims(new JWTToken("id", "https://a.example", key)).aud).toBe(
      "https://a.example/oauth/token",
    );
  });

  it("gives each token its own jti", () => {
    const token = new JWTToken("id", "https://a.example", key);
    expect(claims(token).jti).not.toBe(claims(token).jti);
  });
});
