import { createHmac } from "node:crypto";
import { include } from "@blazetrails/ruby-compat/include";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type {} from "@blazetrails/vitest-matchers";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it, vi } from "vitest";
import { JWK } from "../lib/jwk.js";
import type { KeyBase } from "../lib/jwk/key-base.js";
import { KeyFinder } from "../lib/jwk/key-finder.js";
import { Set as JWKSet } from "../lib/jwk/set.js";
import { Base64 } from "../lib/base64.js";
import {
  DecodeError,
  ExpiredSignature,
  InvalidCritError,
  MalformedTokenError,
  MissingRequiredClaim,
  TokenError,
  VerificationError,
  VerificationKeyError,
} from "../lib/error.js";
import { EncodedToken } from "../lib/encoded-token.js";
import { SigningAlgorithm } from "../lib/jwa/signing-algorithm.js";
import { Token } from "../lib/token.js";

type Payload = Record<string, unknown>;

const PAYLOAD: Payload = { pay: "load" };
const now = () => Math.floor(Date.now() / 1000);

const signedJwt = (payload: Payload = PAYLOAD, header: Payload = {}): string => {
  const t = new Token({ payload, header });
  t.signBang({ algorithm: "HS256", key: "secret" });
  return t.jwt();
};

const detachedPayloadToken = (payload: Payload = PAYLOAD): Token => {
  const t = new Token({ payload });
  t.detachPayloadBang();
  t.signBang({ algorithm: "HS256", key: "secret" });
  return t;
};

const subject = (encodedToken: string = signedJwt()): EncodedToken =>
  new EncodedToken(encodedToken);

const testPkey = (name: string): unknown =>
  OpenSSL.PKey.read(readFileSync(join(import.meta.dirname, "fixtures", "keys", name), "utf8"));

const rsaJwk = (): KeyBase => JWK.new(testPkey("rsa-2048-private.pem"), { alg: "RS256" });

const rsaSignedJwt = (jwk: KeyBase, header: Payload = {}): string => {
  const t = new Token({ payload: PAYLOAD, header });
  t.signBang({ algorithm: "RS256", key: jwk.signingKey() });
  return t.jwt();
};

const raisingKeyFinder = (_token: unknown): never => {
  throw new globalThis.Error("key finder should not be called");
};

describe("JWT::EncodedToken", () => {
  describe("#unverified_payload", () => {
    it("expect(token.unverified_payload).to eq(payload)", () => {
      expect(subject().unverifiedPayload).toEqual(PAYLOAD);
    });

    describe("when payload is detached", () => {
      describe("when payload provided in separate", () => {
        it("expect(token.unverified_payload).to eq(payload)", () => {
          const detached = detachedPayloadToken();
          const token = subject(detached.jwt());
          token.encodedPayload = detached.encodedPayload();
          expect(token.unverifiedPayload).toEqual(PAYLOAD);
        });
      });

      describe("when payload is not provided", () => {
        it("raises decode error", () => {
          const token = subject(detachedPayloadToken().jwt());
          expect(() => token.unverifiedPayload).toThrow(
            new MalformedTokenError("Encoded payload is empty"),
          );
        });
      });
    });

    describe("when payload is not encoded and the b64 crit is enabled", () => {
      it("handles the payload encoding", () => {
        const token = subject(
          "eyJhbGciOiJIUzI1NiIsImI2NCI6ZmFsc2UsImNyaXQiOlsiYjY0Il19..signature",
        );
        token.encodedPayload = '{"foo": "bar"}';
        expect(token.unverifiedPayload).toEqual({ foo: "bar" });
      });
    });

    describe("when token is the empty string", () => {
      it("raises decode error", () => {
        expect(() => subject("").unverifiedPayload).toThrow(
          new MalformedTokenError("Invalid segment encoding"),
        );
      });
    });
  });

  describe("#payload", () => {
    describe("when token is verified using #valid?", () => {
      it("expect(token.payload).to eq(payload)", () => {
        const token = subject();
        token.isValid({ signature: { algorithm: "HS256", key: "secret" } });
        expect(token.payload).toEqual(PAYLOAD);
      });
    });

    describe("when token is verified using #verify_signature! and #verify_claims!", () => {
      it("expect(token.payload).to eq(payload)", () => {
        const token = subject();
        token.verifySignatureBang({ algorithm: "HS256", key: "secret" });
        token.verifyClaimsBang();
        expect(token.payload).toEqual(PAYLOAD);
      });
    });

    describe("when token is checked using #valid_signature? and #valid_claims?", () => {
      it("expect(token.payload).to eq(payload)", () => {
        const token = subject();
        token.isValidSignature({ algorithm: "HS256", key: "secret" });
        token.isValidClaims();
        expect(token.payload).toEqual(PAYLOAD);
      });
    });

    describe("when token is verified using #verify_signature!", () => {
      it("raises an error", () => {
        const token = subject();
        token.verifySignatureBang({ algorithm: "HS256", key: "secret" });
        expect(() => token.payload).toThrow(
          new TokenError("Verify the token claims before accessing the payload"),
        );
      });
    });

    describe("when the payload is not encoded", () => {
      const verifiedToken = (
        payload: Payload,
        unencodedHeader: Payload = { alg: "HS256", b64: false, crit: ["b64"] },
      ) => {
        const signingInput = `${Base64.urlEncode(JSON.stringify(unencodedHeader))}.${JSON.stringify(payload)}`;
        const signature = OpenSSL.HMAC.digest("SHA256", "secret", signingInput);
        const token = subject(`${signingInput}.${Base64.urlEncode(signature)}`);
        token.verifySignatureBang({ algorithm: "HS256", key: "secret" });
        return token;
      };
      const claimsError = new TokenError("Verify the token claims before accessing the payload");

      describe("when only the signature is verified", () => {
        const payload = { exp: now() - 60 };

        it("raises an error after the unverified payload is read", () => {
          const token = verifiedToken(payload);
          expect(token.unverifiedPayload).toEqual(payload);
          expect(() => token.payload).toThrow(claimsError);
        });

        it("still verifies the claims", () => {
          const token = verifiedToken(payload);
          void token.unverifiedPayload;
          expect(() => token.verifyClaimsBang()).toThrow(ExpiredSignature);
          expect(() => token.payload).toThrow(claimsError);
        });
      });

      describe("when the signature and the claims are verified", () => {
        it("returns the payload", () => {
          const payload = { exp: now() + 60 };
          const token = verifiedToken(payload);
          token.verifyClaimsBang();
          expect(token.payload).toEqual(payload);
        });
      });

      describe("when the b64 crit header is missing", () => {
        it("raises JWT::InvalidCritError", () => {
          const token = verifiedToken(PAYLOAD, { alg: "HS256", b64: false });
          expect(() => token.unverifiedPayload).toThrow(
            new InvalidCritError("Crit header missing"),
          );
        });
      });
    });

    describe("when token is verified using #valid_signature? but is not valid", () => {
      it("raises an error", () => {
        const token = subject();
        token.isValidSignature({ algorithm: "HS256", key: "wrong" });
        expect(() => token.payload).toThrow(
          new TokenError("Verify the token signature before accessing the payload"),
        );
      });
    });

    describe("when token is not verified", () => {
      it("raises an error", () => {
        expect(() => subject().payload).toThrow(
          new TokenError("Verify the token signature before accessing the payload"),
        );
      });
    });
  });

  describe("#encoded_payload=", () => {
    const otherPayload = { other: "payload" };
    const otherEncodedPayload = () => {
      const t = new Token({ payload: otherPayload });
      t.signBang({ algorithm: "HS256", key: "secret" });
      return t.encodedPayload();
    };

    describe("when token has been verified", () => {
      const verified = () => {
        const token = subject();
        token.verifyBang({ signature: { algorithm: "HS256", key: "secret" } });
        return token;
      };

      it("requires the token to be verified again", () => {
        const token = verified();
        token.encodedPayload = otherEncodedPayload();

        expect(() => token.payload).toThrow(
          expect.toSatisfy(
            (e: unknown) =>
              e instanceof DecodeError &&
              e.message === "Verify the token signature before accessing the payload",
          ),
        );
      });

      it("discards the previously decoded payload", () => {
        const token = verified();
        token.encodedPayload = otherEncodedPayload();

        expect(token.unverifiedPayload).toEqual(otherPayload);
      });

      it("does not verify against the previous signing input", () => {
        const token = verified();
        token.encodedPayload = otherEncodedPayload();

        expect(() =>
          token.verifyBang({ signature: { algorithm: "HS256", key: "secret" } }),
        ).toThrow(new VerificationError("Signature verification failed"));
      });
    });

    describe("when the payload is reassigned to a matching payload", () => {
      const reassigned = () => {
        const detached = detachedPayloadToken();
        const token = subject(detached.jwt());
        token.encodedPayload = detached.encodedPayload();
        token.verifyBang({ signature: { algorithm: "HS256", key: "secret" } });
        token.encodedPayload = detached.encodedPayload();
        return token;
      };

      it("requires the claims to be verified again", () => {
        const token = reassigned();
        token.verifySignatureBang({ algorithm: "HS256", key: "secret" });

        expect(() => token.payload).toThrow(
          expect.toSatisfy(
            (e: unknown) =>
              e instanceof DecodeError &&
              e.message === "Verify the token claims before accessing the payload",
          ),
        );
      });

      it("can be verified again", () => {
        const token = reassigned();
        token.verifyBang({ signature: { algorithm: "HS256", key: "secret" } });

        expect(token.payload).toEqual(PAYLOAD);
      });
    });
  });

  describe("#header", () => {
    it("expect(token.header).to eq({ 'alg' => 'HS256' })", () => {
      expect(subject().header).toEqual({ alg: "HS256" });
    });

    describe("when token is the empty string", () => {
      it("raises decode error", () => {
        expect(() => subject("").header).toThrow(
          new MalformedTokenError("Invalid segment encoding"),
        );
      });
    });

    for (const json of ["[]", "null", '"header"', "1", "true", "false"]) {
      describe(`when the header is the JSON value ${json}`, () => {
        const encodedToken = `${Base64.urlEncode(json)}.${Base64.urlEncode("{}")}.signature`;
        const error = new MalformedTokenError("Token header not a JSON object");

        it("raises decode error", () => {
          expect(() => subject(encodedToken).header).toThrow(error);
        });

        it("raises decode error when verifying the signature", () => {
          expect(() =>
            subject(encodedToken).verifySignatureBang({ algorithm: "HS256", key: "secret" }),
          ).toThrow(error);
        });

        it("raises decode error when reading the payload", () => {
          expect(() => subject(encodedToken).unverifiedPayload).toThrow(error);
        });
      });
    }
  });

  describe("#signature", () => {
    it("expect(token.signature).to be_a(String)", () => {
      expect(subject().signature).toBeInstanceOf(Uint8Array);
    });
  });

  describe("#signing_input", () => {
    it("expect(token.signing_input).to eq('eyJhbGciOiJIUzI1NiJ9.eyJwYXkiOiJsb2FkIn0')", () => {
      expect(subject().signingInput).toBe("eyJhbGciOiJIUzI1NiJ9.eyJwYXkiOiJsb2FkIn0");
    });
  });

  describe("#verify_signature!", () => {
    describe("when key is valid", () => {
      it("does not raise", () => {
        expect(subject().verifySignatureBang({ algorithm: "HS256", key: "secret" })).toBe(null);
      });
    });

    describe("when key is invalid", () => {
      it("raises an error", () => {
        expect(() => subject().verifySignatureBang({ algorithm: "HS256", key: "wrong" })).toThrow(
          new VerificationError("Signature verification failed"),
        );
      });
    });

    describe("when key is an array with one valid entry", () => {
      it("does not raise", () => {
        expect(
          subject().verifySignatureBang({ algorithm: "HS256", key: ["wrong", "secret"] }),
        ).toBe(null);
      });
    });

    describe("when algorithm is an empty array", () => {
      it("raises an error", () => {
        expect(() => subject().verifySignatureBang({ key: "secret", algorithm: [] })).toThrow(
          new VerificationError("No algorithm provided"),
        );
      });
    });

    describe("when algorithm is not given", () => {
      // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (the VM's arity check).
      it.skip("raises an error", () => {});
    });

    describe("when header has invalid alg value", () => {
      it("does not raise", () => {
        const header = { alg: "HS123" };
        const token = subject(signedJwt(PAYLOAD, header));
        expect(token.header).toEqual(header);
        expect(token.verifySignatureBang({ algorithm: "HS256", key: "secret" })).toBe(null);
      });
    });

    for (const [suffix, inspected] of [
      [".extra", '".extra"'],
      [".", '"."'],
    ]) {
      describe(`when the token is followed by ${inspected}`, () => {
        const token = () => subject(`${signedJwt()}${suffix}`);
        const error = new MalformedTokenError("Too many segments");

        it("raises decode error", () => {
          expect(() => token().verifySignatureBang({ algorithm: "HS256", key: "secret" })).toThrow(
            error,
          );
        });

        it("raises decode error from #valid_signature?", () => {
          expect(() => token().isValidSignature({ algorithm: "HS256", key: "secret" })).toThrow(
            error,
          );
        });

        it("raises decode error from #valid? and #verify!", () => {
          const signature = { algorithm: "HS256", key: "secret" };
          const t = token();

          expect(() => t.isValid({ signature })).toThrow(error);
          expect(() => t.verifyBang({ signature })).toThrow(error);
        });

        it("does not call the key finder", () => {
          expect(() =>
            token().verifySignatureBang({ algorithm: "HS256", keyFinder: raisingKeyFinder }),
          ).toThrow(error);
        });

        it("does not make the payload available", () => {
          const t = token();
          t.verifyClaimsBang();

          expect(() => t.verifySignatureBang({ algorithm: "HS256", key: "secret" })).toThrow(
            MalformedTokenError,
          );
          expect(() => t.payload).toThrow(
            new TokenError("Verify the token signature before accessing the payload"),
          );
        });
      });
    }

    describe("when payload is detached", () => {
      describe("when payload provided in separate", () => {
        it("does not raise", () => {
          const detached = detachedPayloadToken();
          const token = subject(detached.jwt());
          token.encodedPayload = detached.encodedPayload();
          expect(token.verifySignatureBang({ algorithm: "HS256", key: "secret" })).toBe(null);
        });
      });

      describe("when payload is not provided", () => {
        it("raises VerificationError", () => {
          const token = subject(detachedPayloadToken().jwt());
          expect(() => token.verifySignatureBang({ algorithm: "HS256", key: "secret" })).toThrow(
            new VerificationError("Signature verification failed"),
          );
        });
      });
    });

    describe("when key_finder is given", () => {
      it("uses key provided by keyfinder", () => {
        expect(
          subject().verifySignatureBang({ algorithm: "HS256", keyFinder: () => "secret" }),
        ).toBe(null);
      });

      it("can utilize an array provided by keyfinder", () => {
        expect(
          subject().verifySignatureBang({
            algorithm: "HS256",
            keyFinder: () => ["wrong", "secret"],
          }),
        ).toBe(null);
      });

      it("accepts the token when one of several algorithms is allowed", () => {
        expect(
          subject().verifySignatureBang({
            algorithm: ["RS256", "HS256"],
            keyFinder: () => "secret",
          }),
        ).toBe(null);
      });

      it("accepts algorithm names given as symbols and in a different case", () => {
        const token = subject();
        expect(token.verifySignatureBang({ algorithm: "HS256", keyFinder: () => "secret" })).toBe(
          null,
        );
        expect(token.verifySignatureBang({ algorithm: "hs256", keyFinder: () => "secret" })).toBe(
          null,
        );
      });

      it("accepts a custom algorithm object", () => {
        class Custom {
          get alg(): string {
            return "CUSTOM";
          }

          sign(..._args: unknown[]): string {
            return "signature";
          }

          verify(..._args: unknown[]): boolean {
            return true;
          }
        }
        include(Custom, SigningAlgorithm);
        const custom = new Custom() as unknown as SigningAlgorithm;
        const t = new Token({ payload: PAYLOAD });
        t.signBang({ algorithm: custom, key: "secret" });
        const customToken = t.jwt();

        expect(
          new EncodedToken(customToken).verifySignatureBang({
            algorithm: custom,
            keyFinder: () => "secret",
          }),
        ).toBe(null);
      });

      it("reports an unknown algorithm as a configuration error", () => {
        expect(() =>
          subject().verifySignatureBang({ algorithm: "FOO", keyFinder: () => "secret" }),
        ).toThrow(new VerificationKeyError("Algorithm not supported"));
      });

      it("does not load the JWKS through the JWK key finder", () => {
        const loader = { call: vi.fn() };

        expect(() =>
          subject().verifySignatureBang({
            algorithm: "RS256",
            keyFinder: new KeyFinder({ jwks: loader }),
          }),
        ).toThrow(new VerificationError("Signature verification failed"));
        expect(loader.call).not.toHaveBeenCalled();
      });

      describe("when the token algorithm is not allowed", () => {
        it("raises without calling the key finder", () => {
          expect(() =>
            subject().verifySignatureBang({ algorithm: "RS256", keyFinder: raisingKeyFinder }),
          ).toThrow(new VerificationError("Signature verification failed"));
        });

        it("is reported as invalid without calling the key finder", () => {
          const token = subject();
          expect(
            token.isValidSignature({ algorithm: ["RS256", "RS512"], keyFinder: raisingKeyFinder }),
          ).toBe(false);
          expect(
            token.isValid({ signature: { algorithm: "RS256", keyFinder: raisingKeyFinder } }),
          ).toBe(false);
        });

        it("clears an earlier successful verification", () => {
          const token = subject();
          token.verifySignatureBang({ algorithm: "HS256", key: "secret" });
          token.verifyClaimsBang();
          expect(token.payload).toEqual(PAYLOAD);

          expect(token.isValidSignature({ algorithm: "RS256", keyFinder: raisingKeyFinder })).toBe(
            false,
          );
          expect(() => token.payload).toThrow(
            new TokenError("Verify the token signature before accessing the payload"),
          );
        });
      });

      for (const [invalidHeader, inspected] of [
        [{}, "{}"],
        [{ alg: null }, '{"alg" => nil}'],
        [{ alg: [] }, '{"alg" => []}'],
        [{ alg: 123 }, '{"alg" => 123}'],
        [{ alg: true }, '{"alg" => true}'],
        [{ alg: {} }, '{"alg" => {}}'],
      ] as const) {
        describe(`when the token header is ${inspected}`, () => {
          it("raises without calling the key finder", () => {
            const encoded = Base64.urlEncode(globalThis.JSON.stringify(invalidHeader));
            const token = subject(`${encoded}.${Base64.urlEncode("{}")}.signature`);
            expect(() =>
              token.verifySignatureBang({ algorithm: "RS256", keyFinder: raisingKeyFinder }),
            ).toThrow(new VerificationError("Signature verification failed"));
          });
        });
      }

      describe("when no algorithm is given and the key finder provides a JWK", () => {
        it("uses the JWK for verification", () => {
          const jwk = rsaJwk();
          const token = subject(rsaSignedJwt(jwk));
          expect(token.verifySignatureBang({ algorithm: [], keyFinder: () => jwk })).toBe(null);
        });
      });
    });

    describe("when neither key or key_finder is given", () => {
      it("raises an ArgumentError", () => {
        expect(() => subject().verifySignatureBang({ algorithm: "HS256" })).toThrow(
          new ArgumentError("Provide either key or key_finder, not both or neither"),
        );
      });
    });

    describe("when both key or key_finder is given", () => {
      it("raises an ArgumentError", () => {
        expect(() =>
          subject().verifySignatureBang({ algorithm: "HS256", key: "key", keyFinder: "finder" }),
        ).toThrow(new ArgumentError("Provide either key or key_finder, not both or neither"));
      });
    });

    describe("when payload is not encoded", () => {
      it("does not raise", () => {
        const token = subject(
          "eyJhbGciOiJIUzI1NiIsImI2NCI6ZmFsc2UsImNyaXQiOlsiYjY0Il19..A5dxf2s96_n5FLueVuW1Z_vh161FwXZC4YLPff6dmDY",
        );
        token.encodedPayload = "$.02";
        const key = Base64.urlDecode(
          "AyM1SysPpbyDfgZld3umj1qzKObwVMkoqQ-EstJQLr_T-1qS0gZH75aKtMN3Yj0iPS4hcgUuTwjAzZr1Z9CAow",
        );

        expect(token.verifySignatureBang({ algorithm: "HS256", key })).toBe(null);
      });
    });

    describe("when JWT::KeyFinder is used as a key_finder", () => {
      it("uses the keys provided by the JWK key finder", () => {
        const jwk = JWK.new(testPkey("rsa-2048-private.pem"));
        const token = subject(rsaSignedJwt(jwk, { kid: jwk.kid() }));
        const keyFinder = new KeyFinder({ jwks: new JWKSet(jwk) });
        expect(token.verifySignatureBang({ algorithm: "RS256", keyFinder })).toBe(null);
      });
    });

    describe("when RSA JWK is given as a key", () => {
      describe("with empty algorithm array provided", () => {
        it("uses the JWK for verification", () => {
          const jwk = rsaJwk();
          expect(subject(rsaSignedJwt(jwk)).verifySignatureBang({ key: jwk, algorithm: [] })).toBe(
            null,
          );
        });
      });

      describe("with algorithms supported by key provided", () => {
        it("uses the JWK for verification", () => {
          const jwk = rsaJwk();
          expect(
            subject(rsaSignedJwt(jwk)).verifySignatureBang({
              algorithm: ["RS256", "RS512"],
              key: jwk,
            }),
          ).toBe(null);
        });
      });

      describe("with algorithms not supported by key provided", () => {
        it("raises JWT::VerificationKeyError", () => {
          const jwk = rsaJwk();
          expect(() =>
            subject(rsaSignedJwt(jwk)).verifySignatureBang({
              algorithm: ["RS384", "RS512"],
              key: jwk,
            }),
          ).toThrow(
            new VerificationKeyError(
              "Provided JWKs do not support one of the specified algorithms: RS384, RS512",
            ),
          );
        });
      });
    });
  });

  describe("#verify_claims!", () => {
    describe("when required_claims is passed", () => {
      it("raises error", () => {
        expect(() => subject().verifyClaimsBang({ required: ["exp"] })).toThrow(
          new MissingRequiredClaim("Missing required claim exp"),
        );
      });
    });

    describe("exp claim", () => {
      const expiredPayload = () => ({ exp: now() - 10, pay: "load" });
      const token = () => subject(signedJwt(expiredPayload()));
      const expired = new ExpiredSignature("Signature has expired");

      it("verifies the exp", () => {
        const t = token();
        t.verifyClaimsBang({ required: ["exp"] });
        expect(() => t.verifyClaimsBang({ exp: {} })).toThrow(expired);
        t.verifyClaimsBang({ exp: { leeway: 1000 } });
      });

      describe("when no claims are provided", () => {
        it("raises ExpiredSignature error", () => {
          expect(() => token().verifyClaimsBang()).toThrow(expired);
        });
      });

      describe("when claim validation skips verifying the exp claim", () => {
        it("does not raise", () => {
          expect(() => token().verifyClaimsBang({})).not.toThrow();
        });
      });

      describe("when claims given as symbol", () => {
        it("validates the claim", () => {
          expect(() => token().verifyClaimsBang("exp")).toThrow(expired);
        });
      });

      describe("when claims given as a list of symbols", () => {
        it("validates the claim", () => {
          expect(() => token().verifyClaimsBang("exp", "nbf")).toThrow(expired);
        });
      });

      describe("when claims given as a list of symbols and hashes", () => {
        it("validates the claim", () => {
          expect(() =>
            token().verifyClaimsBang({ exp: { leeway: 1000 }, nbf: {} }, "exp", "nbf"),
          ).toThrow(expired);
        });
      });

      describe("when payload is detached", () => {
        describe("when payload provided in separate", () => {
          it("raises claim verification error", () => {
            const detached = detachedPayloadToken(expiredPayload());
            const t = subject(detached.jwt());
            t.encodedPayload = detached.encodedPayload();
            expect(() => t.verifyClaimsBang("exp", "nbf")).toThrow(expired);
          });
        });

        describe("when payload is not provided", () => {
          it("raises decode error", () => {
            const t = subject(detachedPayloadToken(expiredPayload()).jwt());
            expect(() => t.verifyClaimsBang("exp", "nbf")).toThrow(
              new MalformedTokenError("Encoded payload is empty"),
            );
          });
        });
      });
    });

    describe("when header contains crits header", () => {
      const token = () => subject(signedJwt(PAYLOAD, { crit: ["b64"] }));

      describe("when expected crits are missing", () => {
        it("raises an error", () => {
          expect(() => token().verifyClaimsBang({ crit: ["other"] })).toThrow(
            new InvalidCritError("Crit header missing expected values: other"),
          );
        });
      });

      describe("when expected crits are present", () => {
        it("passes verification", () => {
          expect(() => token().verifyClaimsBang({ crit: ["b64"] })).not.toThrow();
        });
      });
    });
  });

  describe("#verify!", () => {
    describe("when key is valid", () => {
      it("does not raise", () => {
        expect(subject().verifyBang({ signature: { algorithm: "HS256", key: "secret" } })).toBe(
          null,
        );
      });
    });

    describe("when key is invalid", () => {
      it("raises an error", () => {
        expect(() =>
          subject().verifyBang({ signature: { algorithm: "HS256", key: "wrong" } }),
        ).toThrow(new VerificationError("Signature verification failed"));
      });
    });

    describe("when claims are invalid", () => {
      it("raises an error", () => {
        const token = subject(signedJwt({ pay: "load", exp: now() - 1000 }));
        expect(() =>
          token.verifyBang({
            signature: { algorithm: "HS256", key: "secret" },
            claims: { exp: { leeway: 900 } },
          }),
        ).toThrow(new ExpiredSignature("Signature has expired"));
      });
    });
  });

  describe("#valid?", () => {
    describe("when key is valid", () => {
      it("returns true", () => {
        expect(subject().isValid({ signature: { algorithm: "HS256", key: "secret" } })).toBe(true);
      });
    });

    describe("when key is invalid", () => {
      it("returns false", () => {
        expect(subject().isValid({ signature: { algorithm: "HS256", key: "wrong" } })).toBe(false);
      });
    });

    describe("when claims are provided as an array", () => {
      it("returns true", () => {
        expect(
          subject().isValid({ signature: { algorithm: "HS256", key: "secret" }, claims: ["exp"] }),
        ).toBe(true);
      });
    });

    describe("when claims are invalid", () => {
      it("returns false", () => {
        const token = subject(signedJwt({ pay: "load", exp: now() - 1000 }));
        expect(
          token.isValid({
            signature: { algorithm: "HS256", key: "secret" },
            claims: { exp: { leeway: 900 } },
          }),
        ).toBe(false);
      });
    });
  });

  describe("#valid_claims?", () => {
    describe("exp claim", () => {
      const token = () => subject(signedJwt({ exp: now() - 10, pay: "load" }));

      describe("when claim is valid", () => {
        it("returns true", () => {
          expect(token().isValidClaims({ exp: { leeway: 1000 } })).toBe(true);
        });
      });

      describe("when claim is invalid", () => {
        it("returns true", () => {
          expect(token().isValidClaims("exp")).toBe(false);
        });
      });

      describe("when no claims are provided", () => {
        it("validates the exp claim and returns false", () => {
          expect(token().isValidClaims()).toBe(false);
        });
      });

      describe("when claim validation skips verifying the exp claim", () => {
        it("returns true", () => {
          expect(token().isValidClaims({})).toBe(true);
        });
      });
    });

    describe("when payload is detached and not provided", () => {
      it("returns false instead of raising", () => {
        expect(subject(detachedPayloadToken().jwt()).isValidClaims("exp")).toBe(false);
      });
    });

    describe("when payload is not valid JSON", () => {
      const encodedToken = () => {
        const headerSegment = Base64.urlEncode('{"alg":"HS256"}');
        const payloadSegment = Base64.urlEncode("not json");
        const signature = Base64.urlEncode(
          new Uint8Array(
            createHmac("sha256", "secret").update(`${headerSegment}.${payloadSegment}`).digest(),
          ),
        );
        return [headerSegment, payloadSegment, signature].join(".");
      };

      it("returns false instead of raising", () => {
        expect(subject(encodedToken()).isValidClaims("exp")).toBe(false);
      });

      it("makes #valid? return false even though the signature is valid", () => {
        const token = subject(encodedToken());
        expect(token.isValidSignature({ algorithm: "HS256", key: "secret" })).toBe(true);
        expect(token.isValid({ signature: { algorithm: "HS256", key: "secret" } })).toBe(false);
      });
    });
  });

  describe("#claim_errors", () => {
    describe("exp claim", () => {
      const token = () => subject(signedJwt({ exp: now() - 10, pay: "load" }));

      describe("when claim is valid", () => {
        it("returns empty array", () => {
          expect(token().claimErrors({ exp: { leeway: 1000 } })).toBeEmpty();
        });
      });

      describe("when claim is invalid", () => {
        it("returns array with error objects", () => {
          expect(
            token()
              .claimErrors("exp")
              .map((e) => e.message),
          ).toEqual(["Signature has expired"]);
        });
      });
    });

    describe("when payload is detached and not provided", () => {
      it("reports the decoding problem instead of raising", () => {
        expect(
          subject(detachedPayloadToken().jwt())
            .claimErrors("exp")
            .map((e) => e.message),
        ).toEqual(["Encoded payload is empty"]);
      });
    });
  });

  describe("integration use-cases", () => {
    describe("simple verify HS256 with defaults", () => {
      it("protects the user from unverified payload access", () => {
        const t = new Token({ payload: { pay: "load" } });
        t.signBang({ algorithm: "HS256", key: "secret_signing_key" });
        const encodedToken = t.jwt();
        const signatureError = new TokenError(
          "Verify the token signature before accessing the payload",
        );
        const claimsError = new TokenError("Verify the token claims before accessing the payload");

        let token = new EncodedToken(encodedToken);

        expect(token.unverifiedPayload).toEqual({ pay: "load" });
        expect(token.header).toEqual({ alg: "HS256" });

        expect(() => token.payload).toThrow(signatureError);

        expect(token.isValidSignature({ algorithm: "HS256", key: "invalid_signing_key" })).toBe(
          false,
        );
        expect(() => token.payload).toThrow(signatureError);

        expect(token.isValidSignature({ algorithm: "HS256", key: "secret_signing_key" })).toBe(
          true,
        );
        expect(() => token.payload).toThrow(claimsError);

        expect(token.isValidClaims({ iss: "issuer" })).toBe(false);
        expect(() => token.payload).toThrow(claimsError);

        expect(token.isValidClaims()).toBe(true);
        expect(token.payload).toEqual({ pay: "load" });

        token = new EncodedToken(encodedToken);

        expect(
          token.isValid({ signature: { algorithm: "HS256", key: "invalid_signing_key" } }),
        ).toBe(false);
        expect(() => token.payload).toThrow(signatureError);

        expect(
          token.isValid({ signature: { algorithm: "HS256", key: "secret_signing_key" } }),
        ).toBe(true);
        expect(token.payload).toEqual({ pay: "load" });
      });
    });
  });
});
