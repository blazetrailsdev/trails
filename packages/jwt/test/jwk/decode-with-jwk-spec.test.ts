import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import {
  IncorrectAlgorithm,
  JWK,
  JWT,
  MalformedTokenError,
  SignatureError,
  VerificationKeyError,
} from "../../lib/jwt.js";
import type { KeyBase } from "../../lib/jwk/key-base.js";

type Params = Record<string, unknown>;

const testPkey = (name: string): InstanceType<typeof OpenSSL.PKey.RSA> =>
  OpenSSL.PKey.read(
    readFileSync(join(import.meta.dirname, "..", "fixtures", "keys", name), "utf8"),
  );

describe("JWT", () => {
  describe(".decode for JWK usecase", () => {
    const keypair = testPkey("rsa-2048-private.pem");
    const jwk = JWK.new(keypair);
    const tokenPayload = { data: "something" };
    const algorithm = "RS512";
    const x5t = Base64.urlsafeEncode64(OpenSSL.Digest.SHA1.digest(keypair.toDer()), {
      padding: false,
    });

    const publicJwks = (validKey: Params = jwk.export()) => ({
      keys: [validKey, { kid: "not_the_correct_one", kty: "oct", k: "secret" }],
    });
    const signedToken = (tokenHeaders: Params = { kid: jwk.kid() }) =>
      JWT.encode(tokenPayload, jwk.signingKey(), algorithm, tokenHeaders);

    describe("when JWK features are used manually", () => {
      it("is able to decode the token", () => {
        const [payload] = JWT.decode(
          signedToken(),
          null,
          true,
          { algorithms: [algorithm] },
          (header, _payload) =>
            JWK.import(publicJwks().keys.find((key) => key["kid"] === header["kid"])).verifyKey(),
        );
        expect(payload).toEqual(tokenPayload);
      });
    });

    describe("when jwk keys are given as an array", () => {
      describe("and kid is in the set", () => {
        it("is able to decode the token", () => {
          const [payload] = JWT.decode(signedToken(), null, true, {
            algorithms: [algorithm],
            jwks: publicJwks(),
          });
          expect(payload).toEqual(tokenPayload);
        });
      });

      describe("and kid is not in the set", () => {
        it("raises an exception", () => {
          const jwks = publicJwks();
          jwks.keys[0]["kid"] = "NOT_A_MATCH";
          expect(() =>
            JWT.decode(signedToken(), null, true, { algorithms: [algorithm], jwks }),
          ).toThrow(
            expect.objectContaining({
              constructor: SignatureError,
              message: expect.stringMatching(/Could not find public key for kid .*/),
            }),
          );
        });
      });

      describe("and x5t is in the set", () => {
        it("is able to decode the token", () => {
          const [payload] = JWT.decode(signedToken({ x5t }), null, true, {
            algorithms: [algorithm],
            jwks: publicJwks({ ...jwk.export(), x5t }),
            keyFields: ["x5t"],
          });
          expect(payload).toEqual(tokenPayload);
        });
      });

      describe("and both kid and x5t is in the set", () => {
        it("is able to decode the token based on the priority of the key defined in key_fields", () => {
          const [payload] = JWT.decode(signedToken({ x5t, kid: "NOT_A_MATCH" }), null, true, {
            algorithms: [algorithm],
            jwks: publicJwks({ ...jwk.export(), x5t }),
            keyFields: ["x5t", "kid"],
          });
          expect(payload).toEqual(tokenPayload);
        });
      });

      describe("no keys are found in the set", () => {
        it("raises an exception", () => {
          expect(() =>
            JWT.decode(signedToken(), null, true, { algorithms: [algorithm], jwks: { keys: [] } }),
          ).toThrow(new SignatureError("No keys found in jwks"));
        });
      });

      describe("token does not know the kid", () => {
        it("raises an exception", () => {
          expect(() =>
            JWT.decode(signedToken({}), null, true, {
              algorithms: [algorithm],
              jwks: publicJwks(),
            }),
          ).toThrow(new SignatureError("No key id (kid) or x5t found from token headers"));
        });
      });
    });

    describe("when jwk keys are loaded using a proc/lambda", () => {
      it("decodes the token", () => {
        const [payload] = JWT.decode(signedToken(), null, true, {
          algorithms: [algorithm],
          jwks: (_opts: unknown) => publicJwks(),
        });
        expect(payload).toEqual(tokenPayload);
      });
    });

    describe("when jwk keys are rotated", () => {
      it("decodes the token", () => {
        const keyLoader = (options: Params) =>
          options["invalidate"] ? publicJwks() : { keys: [] };
        const [payload] = JWT.decode(signedToken(), null, true, {
          algorithms: [algorithm],
          jwks: keyLoader,
        });
        expect(payload).toEqual(tokenPayload);
      });
    });

    describe("when jwk keys are loaded from JSON with string keys", () => {
      it("decodes the token", () => {
        const keyLoader = (_options: unknown) => JSON.parse(JSON.stringify(publicJwks()));
        const [payload] = JWT.decode(signedToken(), null, true, {
          algorithms: [algorithm],
          jwks: keyLoader,
        });
        expect(payload).toEqual(tokenPayload);
      });
    });

    describe("when the token kid is nil", () => {
      describe("and allow_nil_kid is specified", () => {
        it("decodes the token", () => {
          const keyLoader = (_options: unknown) => JSON.parse(JSON.stringify(publicJwks()));
          const [payload] = JWT.decode(signedToken({}), null, true, {
            algorithms: ["RS512"],
            jwks: keyLoader,
            allowNilKid: true,
          });
          expect(payload).toEqual(tokenPayload);
        });
      });
    });

    describe("when the token kid is not a string", () => {
      it("raises an exception", () => {
        expect(() =>
          JWT.decode(signedToken({ kid: 5 }), null, true, {
            algorithms: ["RS512"],
            jwks: publicJwks(),
          }),
        ).toThrow(new MalformedTokenError("Invalid type for kid header parameter"));
      });
    });

    describe("mixing algorithms using kid header", () => {
      const hmacJwk = JWK.new("secret");
      const rsaJwk = JWK.new(testPkey("rsa-2048-private.pem"));
      const ecJwkSecp384r1: KeyBase = JWK.new(testPkey("ec384-private.pem"));
      const ecJwkSecp521r1: KeyBase = JWK.new(testPkey("ec512-private.pem"));
      const jwks = {
        keys: [
          hmacJwk.export({ includePrivate: true }),
          rsaJwk.export(),
          ecJwkSecp384r1.export(),
          ecJwkSecp521r1.export(),
        ],
      };
      const irrelevant = "is not really relevant in the scenario";

      describe("when RSA key is pointed to as HMAC secret", () => {
        it("raises JWT::VerificationKeyError", () => {
          const signedToken = JWT.encode({ foo: "bar" }, irrelevant, "HS256", {
            kid: rsaJwk.kid(),
          });
          expect(() =>
            JWT.decode(signedToken, null, true, { algorithms: ["HS256"], jwks }),
          ).toThrow(new VerificationKeyError("HMAC key expected to be a String"));
        });
      });

      describe("when EC key is pointed to as HMAC secret", () => {
        it("raises JWT::VerificationKeyError", () => {
          const signedToken = JWT.encode({ foo: "bar" }, irrelevant, "HS256", {
            kid: ecJwkSecp384r1.kid(),
          });
          expect(() =>
            JWT.decode(signedToken, null, true, { algorithms: ["HS256"], jwks }),
          ).toThrow(new VerificationKeyError("HMAC key expected to be a String"));
        });
      });

      describe("when EC key is pointed to as RSA public key", () => {
        it("fails in some way", () => {
          const signedToken = JWT.encode({ foo: "bar" }, rsaJwk.signingKey(), algorithm, {
            kid: ecJwkSecp384r1.kid(),
          });
          expect(() =>
            JWT.decode(signedToken, null, true, { algorithms: [algorithm], jwks }),
          ).toThrow(
            new VerificationKeyError(
              "The given key is a OpenSSL::PKey::EC. It has to be an OpenSSL::PKey::RSA instance",
            ),
          );
        });
      });

      describe("when HMAC secret is pointed to as RSA public key", () => {
        it("fails in some way", () => {
          const signedToken = JWT.encode({ foo: "bar" }, rsaJwk.signingKey(), algorithm, {
            kid: hmacJwk.kid(),
          });
          expect(() =>
            JWT.decode(signedToken, null, true, { algorithms: [algorithm], jwks }),
          ).toThrow(
            new VerificationKeyError(
              "The given key is a String. It has to be an OpenSSL::PKey::RSA instance",
            ),
          );
        });
      });

      describe("when HMAC secret is pointed to as EC public key", () => {
        it("fails in some way", () => {
          const signedToken = JWT.encode({ foo: "bar" }, ecJwkSecp384r1.signingKey(), "ES384", {
            kid: hmacJwk.kid(),
          });
          expect(() =>
            JWT.decode(signedToken, null, true, { algorithms: ["ES384"], jwks }),
          ).toThrow(
            new VerificationKeyError(
              "The given key is a String. It has to be an OpenSSL::PKey::EC instance",
            ),
          );
        });
      });

      describe("when ES384 key is pointed to as ES512 key", () => {
        it("fails in some way", () => {
          const signedToken = JWT.encode({ foo: "bar" }, ecJwkSecp384r1.signingKey(), "ES384", {
            kid: ecJwkSecp521r1.kid(),
          });
          expect(() =>
            JWT.decode(signedToken, null, true, { algorithms: ["ES384"], jwks }),
          ).toThrow(
            new IncorrectAlgorithm(
              "payload algorithm is ES384 but ES512 verification key was provided",
            ),
          );
        });
      });
    });
  });
});
