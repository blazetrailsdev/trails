import { readFileSync } from "node:fs";
import { Time } from "@blazetrails/date";
import { Base64DecodeError, JWT, VerificationError } from "@blazetrails/jwt";
import { JSON as RbJSON } from "@blazetrails/ruby-compat/json";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JWTValidator, TokenValidationError } from "../../../lib/omniauth-auth0.js";
import "../../helper.js";
import {
  makeJwks,
  makeRs256Token as encodeRs256Token,
  stubJwks,
  validJwksKid,
} from "../../support/jwks.js";

const clientId = "CLIENT_ID";
const clientSecret = "CLIENT_SECRET";
const domain = "samples.auth0.com";

const makeJwtValidator = (options: { domain?: string; issuer?: string } = {}) =>
  new JWTValidator({ domain, clientId, clientSecret, ...options });

let jwtValidator: JWTValidator;

function hasCorrectIssuerAndDomain(issuer: string): void {
  beforeEach(() => {
    jwtValidator = makeJwtValidator({ issuer });
  });

  it("should have the correct issuer", () => {
    expect(jwtValidator.issuer).toEqual("https://different.auth0.com/");
  });

  it("should have the correct domain", () => {
    expect(jwtValidator.domain).toEqual("https://samples.auth0.com/");
  });
}

describe("OmniAuth::Auth0::JWTValidator", () => {
  const futureTimecode = 32_503_680_000;
  const pastTimecode = 303_912_000;
  const rsaPrivateKey = OpenSSL.PKey.RSA.generate(2048);
  const validJwks = makeJwks(rsaPrivateKey);

  const jwks = JSON.parse(
    readFileSync(new URL("../../resources/jwks.json", import.meta.url), "utf8"),
  ) as { keys: { x5c: string[] }[] };

  const makeHs256Token = (payload: object = { sub: "abc123" }, secret = clientSecret) =>
    JWT.encode(payload, secret, "HS256");

  const makeRs256Token = (payload: object = { sub: "abc123" }, kid = validJwksKid) =>
    encodeRs256Token(payload, rsaPrivateKey, kid);

  const stubCompleteAndExpectedJwks = () =>
    stubJwks({
      "https://samples.auth0.com/.well-known/jwks.json": jwks,
      "https://example.org/.well-known/jwks.json": validJwks,
    });

  beforeEach(() => {
    jwtValidator = makeJwtValidator();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("JWT verifier default values", () => {
    it("should have the correct issuer", () => {
      expect(jwtValidator.issuer).toEqual("https://samples.auth0.com/");
    });
  });

  describe("JWT verifier token_head", () => {
    it("should parse the head of a valid JWT", () => {
      expect(jwtValidator.tokenHead(makeHs256Token()).alg).toEqual("HS256");
    });

    it("should fail parsing the head of a blank JWT", () => {
      expect(jwtValidator.tokenHead("")).toEqual({});
    });

    it("should fail parsing the head of an invalid JWT", () => {
      expect(jwtValidator.tokenHead(".")).toEqual({});
    });

    it("should throw an exception for invalid JSON", () => {
      expect(() => jwtValidator.tokenHead("QXV0aDA=")).toThrow(RbJSON.ParserError);
    });
  });

  describe("JWT verifier jwks_public_cert", () => {
    it("should return a public_key", () => {
      const x5c = jwks.keys[0].x5c[0];
      const publicCert = jwtValidator.jwksPublicCert(x5c);
      expect(publicCert instanceof OpenSSL.PKey.RSA).toEqual(true);
    });

    it("should fail with an invalid x5c", () => {
      expect(() => jwtValidator.jwksPublicCert("QXV0aDA=")).toThrow(OpenSSL.X509.CertificateError);
    });
  });

  describe("JWT verifier jwks key parsing", () => {
    beforeEach(stubCompleteAndExpectedJwks);

    it("should return a key", async () => {
      expect(await jwtValidator.jwksKey("alg", validJwksKid)).toEqual("RS256");
    });

    it("should return an x5c key", async () => {
      const x5c = (await jwtValidator.jwksKey("x5c", validJwksKid)) as string[];
      expect(x5c.length).toEqual(1);
    });

    it("should return nil if there is not key", async () => {
      expect(await jwtValidator.jwksKey("auth0", validJwksKid)).toEqual(null);
    });

    it("should return nil if the key ID is invalid", async () => {
      expect(await jwtValidator.jwksKey("alg", `${validJwksKid}_invalid`)).toEqual(null);
    });
  });

  describe("JWT verifier custom issuer", () => {
    describe("same as domain", () => {
      beforeEach(() => {
        jwtValidator = makeJwtValidator({ issuer: domain });
      });

      it("should have the correct issuer", () => {
        expect(jwtValidator.issuer).toEqual("https://samples.auth0.com/");
      });

      it("should have the correct domain", () => {
        expect(jwtValidator.issuer).toEqual("https://samples.auth0.com/");
      });
    });

    describe("different from domain", () => {
      describe("without protocol and trailing slash", () => {
        hasCorrectIssuerAndDomain("different.auth0.com");
      });

      describe("with protocol and trailing slash", () => {
        hasCorrectIssuerAndDomain("https://different.auth0.com/");
      });
    });
  });

  describe("JWT verifier verify", () => {
    beforeEach(() => {
      stubCompleteAndExpectedJwks();
      const seconds = Time.now().toI();
      vi.spyOn(Time, "now").mockImplementation(() => Time.at(seconds));
    });

    it("should fail when JWT is nil", async () => {
      await expect(jwtValidator.verify(null)).rejects.toThrow(
        new TokenValidationError("ID token is required but missing"),
      );
    });

    it("should fail when JWT is not well-formed", async () => {
      await expect(jwtValidator.verify("abc.123")).rejects.toThrow(
        new TokenValidationError("ID token could not be decoded"),
      );
    });

    it("should fail with missing issuer", async () => {
      await expect(jwtValidator.verify(makeHs256Token())).rejects.toThrow(
        new TokenValidationError("Issuer (iss) claim must be a string present in the ID token"),
      );
    });

    it("should fail with invalid issuer", async () => {
      const payload = {
        iss: "https://auth0.com/",
      };
      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError(
          "Issuer (iss) claim mismatch in the ID token, expected (https://samples.auth0.com/), found (https://auth0.com/)",
        ),
      );
    });

    it("should fail when subject is missing", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "",
      };
      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError("Subject (sub) claim must be a string present in the ID token"),
      );
    });

    it("should fail with missing audience", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
      };
      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError(
          "Audience (aud) claim must be a string or array of strings present in the ID token",
        ),
      );
    });

    it("should fail with invalid audience", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: "Auth0",
      };
      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError(
          `Audience (aud) claim mismatch in the ID token; expected ${clientId} but found Auth0`,
        ),
      );
    });

    it("should fail when missing expiration", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError(
          "Expiration time (exp) claim must be a number present in the ID token",
        ),
      );
    });

    it("should fail when past expiration", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: pastTimecode,
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError(
          `Expiration time (exp) claim error in the ID token; current time (${Time.now()}) is after expiration time (${Time.at(pastTimecode + 60)})`,
        ),
      );
    });

    it("should pass when past expiration but within default leeway", async () => {
      const exp = Time.now().toI() - 59;
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: exp,
        iat: pastTimecode,
      };

      const token = makeHs256Token(payload);
      const idToken = await jwtValidator.verify(token);
      expect(idToken.exp).toEqual(exp);
    });

    it("should fail when past expiration and outside default leeway", async () => {
      const exp = Time.now().toI() - 61;
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: exp,
        iat: pastTimecode,
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError(
          `Expiration time (exp) claim error in the ID token; current time (${Time.now()}) is after expiration time (${Time.at(exp + 60)})`,
        ),
      );
    });

    it("should fail when missing iat", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: futureTimecode,
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError("Issued At (iat) claim must be a number present in the ID token"),
      );
    });

    it("should fail when authorize params has nonce but nonce is missing in the token", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token, { nonce: "noncey" })).rejects.toThrow(
        new TokenValidationError("Nonce (nonce) claim must be a string present in the ID token"),
      );
    });

    it("should fail when authorize params has nonce but token nonce does not match", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
        nonce: "mismatch",
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token, { nonce: "noncey" })).rejects.toThrow(
        new TokenValidationError(
          "Nonce (nonce) claim value mismatch in the ID token; expected (noncey), found (mismatch)",
        ),
      );
    });

    it("should fail when “aud” is an array of strings and azp claim is not present", async () => {
      const aud = [clientId, `https://${domain}/userinfo`];
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: aud,
        exp: futureTimecode,
        iat: pastTimecode,
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError(
          "Authorized Party (azp) claim must be a string present in the ID token when Audience (aud) claim has multiple values",
        ),
      );
    });

    it('should fail when "azp" claim doesnt match the expected aud', async () => {
      const aud = [clientId, `https://${domain}/userinfo`];
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: aud,
        exp: futureTimecode,
        iat: pastTimecode,
        azp: "not_expected",
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError(
          `Authorized Party (azp) claim mismatch in the ID token; expected (${clientId}), found (not_expected)`,
        ),
      );
    });

    it("should fail when “max_age” sent on the authentication request and this claim is not present", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token, { max_age: 60 })).rejects.toThrow(
        new TokenValidationError(
          "Authentication Time (auth_time) claim must be a number present in the ID token when Max Age (max_age) is specified",
        ),
      );
    });

    it("should fail when “max_age” sent on the authentication request and this claim added the “max_age” value doesn’t represent a date in the future", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
        auth_time: pastTimecode,
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token, { max_age: 60 })).rejects.toThrow(
        new TokenValidationError(
          `Authentication Time (auth_time) claim in the ID token indicates that too much time has passed since the last end-user authentication. Current time (${Time.now()}) is after last auth time (${Time.at(pastTimecode + 60 + 60)})`,
        ),
      );
    });

    it("should fail when “max_age” sent on the authentication request and this claim added the “max_age” value doesn’t represent a date in the future, outside the default leeway", async () => {
      const now = Time.now().toI();
      const authTime = now - 121;
      const maxAge = 60;
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
        auth_time: authTime,
      };

      const token = makeHs256Token(payload);
      await expect(jwtValidator.verify(token, { max_age: maxAge })).rejects.toThrow(
        new TokenValidationError(
          `Authentication Time (auth_time) claim in the ID token indicates that too much time has passed since the last end-user authentication. Current time (${Time.now()}) is after last auth time (${Time.at(authTime + maxAge + 60)})`,
        ),
      );
    });

    it("should verify when “max_age” sent on the authentication request and this claim added the “max_age” value doesn’t represent a date in the future, outside the default leeway", async () => {
      const now = Time.now().toI();
      const authTime = now - 119;
      const maxAge = 60;
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
        auth_time: authTime,
      };

      const token = makeHs256Token(payload);
      const idToken = await jwtValidator.verify(token, { max_age: maxAge });
      expect(idToken.auth_time).toEqual(authTime);
    });

    describe("Organization claim validation", () => {
      it("should fail when authorize params has organization but org_id is missing in the token", async () => {
        const payload = {
          iss: `https://${domain}/`,
          sub: "sub",
          aud: clientId,
          exp: futureTimecode,
          iat: pastTimecode,
        };

        const token = makeHs256Token(payload);
        await expect(jwtValidator.verify(token, { organization: "org_123" })).rejects.toThrow(
          new TokenValidationError(
            "Organization Id (org_id) claim must be a string present in the ID token",
          ),
        );
      });

      it("should fail when authorize params has organization but org_name is missing in the token", async () => {
        const payload = {
          iss: `https://${domain}/`,
          sub: "sub",
          aud: clientId,
          exp: futureTimecode,
          iat: pastTimecode,
        };

        const token = makeHs256Token(payload);
        await expect(
          jwtValidator.verify(token, { organization: "my-organization" }),
        ).rejects.toThrow(
          new TokenValidationError(
            "Organization Name (org_name) claim must be a string present in the ID token",
          ),
        );
      });

      it("should fail when authorize params has organization but token org_id does not match", async () => {
        const payload = {
          iss: `https://${domain}/`,
          sub: "sub",
          aud: clientId,
          exp: futureTimecode,
          iat: pastTimecode,
          org_id: "org_5678",
        };

        const token = makeHs256Token(payload);
        await expect(jwtValidator.verify(token, { organization: "org_1234" })).rejects.toThrow(
          new TokenValidationError(
            "Organization Id (org_id) claim value mismatch in the ID token; expected 'org_1234', found 'org_5678'",
          ),
        );
      });

      it("should fail when authorize params has organization but token org_name does not match", async () => {
        const payload = {
          iss: `https://${domain}/`,
          sub: "sub",
          aud: clientId,
          exp: futureTimecode,
          iat: pastTimecode,
          org_name: "another-organization",
        };

        const token = makeHs256Token(payload);
        await expect(
          jwtValidator.verify(token, { organization: "my-organization" }),
        ).rejects.toThrow(
          new TokenValidationError(
            "Organization Name (org_name) claim value mismatch in the ID token; expected 'my-organization', found 'another-organization'",
          ),
        );
      });

      it("should not fail when correctly given an organization ID", async () => {
        const payload = {
          iss: `https://${domain}/`,
          sub: "sub",
          aud: clientId,
          exp: futureTimecode,
          iat: pastTimecode,
          org_id: "org_1234",
        };

        const token = makeHs256Token(payload);
        await jwtValidator.verify(token, { organization: "org_1234" });
      });

      it("should not fail when correctly given an organization name", async () => {
        const payload = {
          iss: `https://${domain}/`,
          sub: "sub",
          aud: clientId,
          exp: futureTimecode,
          iat: pastTimecode,
          org_name: "my-organization",
        };

        const token = makeHs256Token(payload);
        await jwtValidator.verify(token, { organization: "my-organization" });
      });

      it("should not fail when given an organization name in a different casing", async () => {
        const payload = {
          iss: `https://${domain}/`,
          sub: "sub",
          aud: clientId,
          exp: futureTimecode,
          iat: pastTimecode,
          org_name: "my-organization",
        };

        const token = makeHs256Token(payload);
        await jwtValidator.verify(token, { organization: "MY-ORGANIZATION" });
      });
    });
    it("should fail for RS256 token when kid is incorrect", async () => {
      const domain = "example.org";
      const sub = "abc123";
      const payload = {
        sub: sub,
        exp: futureTimecode,
        iss: `https://${domain}/`,
        iat: pastTimecode,
        aud: clientId,
      };
      const invalidKid = "invalid-kid";
      const token = makeRs256Token(payload, invalidKid);
      await expect(makeJwtValidator({ domain }).verify(token)).rejects.toThrow(
        new TokenValidationError("Could not find a public key for Key ID (kid) 'invalid-kid'"),
      );
    });

    it("should fail when RS256 token has invalid signature", async () => {
      const domain = "example.org";
      const sub = "abc123";
      const payload = {
        sub: sub,
        exp: futureTimecode,
        iss: `https://${domain}/`,
        iat: pastTimecode,
        aud: clientId,
      };
      const token = makeRs256Token(payload) + "bad";
      await expect(makeJwtValidator({ domain }).verify(token)).rejects.toThrow(
        new Base64DecodeError("Invalid base64 encoding"),
      );
    });

    it("should fail when algorithm is not RS256 or HS256", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "abc123",
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
      };
      const token = JWT.encode(payload, "secret", "HS384");
      await expect(jwtValidator.verify(token)).rejects.toThrow(
        new TokenValidationError(
          "Signature algorithm of HS384 is not supported. Expected the ID token to be signed with RS256 or HS256",
        ),
      );
    });

    it("should fail when HS256 token has invalid signature", async () => {
      const payload = {
        iss: `https://${domain}/`,
        sub: "abc123",
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
      };
      const token = makeHs256Token(payload, "bad_secret");
      await expect(jwtValidator.verify(token)).rejects.toThrow(VerificationError);
    });

    it("should verify a valid HS256 token with multiple audiences", async () => {
      const audience = [clientId, `https://${domain}/userinfo`];
      const payload = {
        iss: `https://${domain}/`,
        sub: "sub",
        aud: audience,
        exp: futureTimecode,
        iat: pastTimecode,
        azp: clientId,
      };
      const token = makeHs256Token(payload);
      const idToken = await jwtValidator.verify(token);
      expect(idToken.aud).toEqual(audience);
    });

    it("should verify a standard HS256 token", async () => {
      const sub = "abc123";
      const payload = {
        iss: `https://${domain}/`,
        sub: sub,
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
      };
      const token = makeHs256Token(payload);
      const verifiedToken = await jwtValidator.verify(token);
      expect(verifiedToken.sub).toEqual(sub);
    });

    it("should verify a standard RS256 token", async () => {
      const domain = "example.org";
      const sub = "abc123";
      const payload = {
        sub: sub,
        exp: futureTimecode,
        iss: `https://${domain}/`,
        iat: pastTimecode,
        aud: clientId,
      };
      const token = makeRs256Token(payload);
      const verifiedToken = await makeJwtValidator({ domain }).verify(token);
      expect(verifiedToken.sub).toEqual(sub);
    });

    it("should verify a HS256 JWT signature when calling verify signature directly", async () => {
      const sub = "abc123";
      const payload = {
        iss: `https://${domain}/`,
        sub: sub,
        aud: clientId,
        exp: futureTimecode,
        iat: pastTimecode,
      };
      const token = makeHs256Token(payload);
      const verifiedTokenSignature = await jwtValidator.verifySignature(token);
      expect(verifiedTokenSignature[0]).toEqual("CLIENT_SECRET");
      expect(verifiedTokenSignature[1]).toEqual("HS256");
    });

    it("should verify a RS256 JWT signature verify signature directly", async () => {
      const domain = "example.org";
      const sub = "abc123";
      const payload = {
        sub: sub,
        exp: futureTimecode,
        iss: `https://${domain}/`,
        iat: pastTimecode,
        aud: clientId,
      };
      const token = makeRs256Token(payload);
      const verifiedTokenSignature = await makeJwtValidator({ domain }).verifySignature(token);
      expect(verifiedTokenSignature.length).toBe(2);
      expect(verifiedTokenSignature[0]).toBeInstanceOf(OpenSSL.PKey.RSA);
      expect(verifiedTokenSignature[1]).toEqual("RS256");
    });
  });
});
