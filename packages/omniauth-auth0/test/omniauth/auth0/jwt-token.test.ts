import type {} from "@blazetrails/vitest-matchers";
import { Time } from "@blazetrails/date";
import { JWT } from "@blazetrails/jwt";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JWTToken } from "../../../lib/omniauth-auth0.js";
import "../../helper.js";

describe("OmniAuth::Auth0::JWTToken", () => {
  const clientId = "CLIENT_ID";
  const domainUrl = "https://samples.auth0.com";
  const uuid = "12345678-1234-5678-1234-567812345678";
  const now = () => Time.now().utc().toI();

  beforeEach(() => {
    vi.spyOn(SecureRandom, "uuid").mockReturnValue(uuid);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#jwt_token", () => {
    const clientAssertionSigningKey = OpenSSL.PKey.RSA.generate(2048);

    it("generates a valid JWT token", () => {
      const jwtToken = new JWTToken(
        clientId,
        domainUrl,
        clientAssertionSigningKey,
        "RS256",
      ).jwtToken();
      const [decodedToken] = JWT.decode(jwtToken, clientAssertionSigningKey, true, {
        algorithm: "RS256",
      }) as [Record<string, unknown>, unknown];

      expect(decodedToken.iss).toEqual(clientId);
      expect(decodedToken.sub).toEqual(clientId);
      expect(decodedToken.aud).toEqual(`${domainUrl}/oauth/token`);
      expect(decodedToken.iat).toBeWithinDelta(now(), 5);
      expect(decodedToken.exp).toEqual((decodedToken.iat as number) + 60);
      expect(decodedToken.jti).toEqual(uuid);
    });

    it("defaults to RS256 algorithm if not specified", () => {
      const jwtToken = new JWTToken(clientId, domainUrl, clientAssertionSigningKey).jwtToken();
      const [decodedToken] = JWT.decode(jwtToken, clientAssertionSigningKey, true, {
        algorithm: "RS256",
      }) as [Record<string, unknown>, unknown];

      expect(decodedToken.iss).toEqual(clientId);
      expect(decodedToken.sub).toEqual(clientId);
      expect(decodedToken.aud).toEqual(`${domainUrl}/oauth/token`);
      expect(decodedToken.iat).toBeWithinDelta(now(), 5);
      expect(decodedToken.exp).toEqual((decodedToken.iat as number) + 60);
      expect(decodedToken.jti).toEqual(uuid);
    });

    describe("when using ES256 algorithm", () => {
      const clientAssertionSigningKey = OpenSSL.PKey.EC.generate("prime256v1");

      it("generates a valid JWT token", () => {
        const jwtToken = new JWTToken(
          clientId,
          domainUrl,
          clientAssertionSigningKey,
          "ES256",
        ).jwtToken();
        const [decodedToken] = JWT.decode(jwtToken, clientAssertionSigningKey, true, {
          algorithm: "ES256",
        }) as [Record<string, unknown>, unknown];

        expect(decodedToken.iss).toEqual(clientId);
        expect(decodedToken.sub).toEqual(clientId);
        expect(decodedToken.aud).toEqual(`${domainUrl}/oauth/token`);
        expect(decodedToken.iat).toBeWithinDelta(now(), 5);
        expect(decodedToken.exp).toEqual((decodedToken.iat as number) + 60);
        expect(decodedToken.jti).toEqual(uuid);
      });

      it("accepts client_assertion_signing_key_token_params as a string", () => {
        const jwtToken = new JWTToken(
          clientId,
          domainUrl,
          clientAssertionSigningKey,
          "ES256",
        ).jwtToken();
        const [decodedToken] = JWT.decode(jwtToken, clientAssertionSigningKey, true, {
          algorithm: "ES256",
        }) as [Record<string, unknown>, unknown];

        expect(decodedToken.iss).toEqual(clientId);
        expect(decodedToken.sub).toEqual(clientId);
        expect(decodedToken.aud).toEqual(`${domainUrl}/oauth/token`);
        expect(decodedToken.iat).toBeWithinDelta(now(), 5);
        expect(decodedToken.exp).toEqual((decodedToken.iat as number) + 60);
        expect(decodedToken.jti).toEqual(uuid);
      });
    });
  });
});
