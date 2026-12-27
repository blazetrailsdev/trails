import { readFileSync } from "node:fs";
import { JWT } from "@blazetrails/jwt";
import { JSON as RbJSON } from "@blazetrails/ruby-compat/json";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JWTValidator } from "../../../lib/omniauth-auth0.js";
import { makeJwks, stubJwks, validJwksKid } from "../../support/jwks.js";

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
  const rsaPrivateKey = OpenSSL.PKey.RSA.generate(2048);
  const validJwks = makeJwks(rsaPrivateKey);

  const jwks = JSON.parse(
    readFileSync(new URL("../../resources/jwks.json", import.meta.url), "utf8"),
  ) as { keys: { x5c: string[] }[] };

  const makeHs256Token = (payload: object = { sub: "abc123" }, secret = clientSecret) =>
    JWT.encode(payload, secret, "HS256");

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
});
