import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { EncodeError, MissingRequiredClaim } from "../lib/error.js";
import { EncodedToken } from "../lib/encoded-token.js";
import { EC } from "../lib/jwk/ec.js";
import { RSA } from "../lib/jwk/rsa.js";
import { Token } from "../lib/token.js";
import { JWT } from "../lib/jwt.js";

const testPkey = (name: string) =>
  OpenSSL.PKey.read(readFileSync(join(import.meta.dirname, "fixtures", "keys", name), "utf8"));

describe("JWT::Token", () => {
  const payload: Record<string, unknown> = { pay: "load" };
  let header: Record<string, unknown> = {};
  const token = () => new Token({ payload, header });

  describe("#sign!", () => {
    it("signs the token", () => {
      const subject = token();
      subject.signBang({ algorithm: "HS256", key: "secret" });

      expect(
        new EncodedToken(subject.jwt()).isValidSignature({ algorithm: "HS256", key: "secret" }),
      ).toBe(true);
    });

    describe("when signed twice", () => {
      it("raises", () => {
        const subject = token();
        subject.signBang({ algorithm: "HS256", key: "secret" });

        expect(() => subject.signBang({ algorithm: "HS256", key: "secret" })).toThrow(EncodeError);
      });
    });

    describe("when RSA JWK is given as key", () => {
      const jwk = () => new RSA(new OpenSSL.PKey.RSA(2048), { alg: "RS256" });

      it("signs the token", () => {
        const key = jwk();
        const subject = token();
        subject.signBang({ key, algorithm: [] });

        expect(
          new EncodedToken(subject.jwt()).isValidSignature({
            algorithm: "RS256",
            key: key.verifyKey(),
          }),
        ).toBe(true);
      });

      describe("with algorithm provided in sign call", () => {
        it("signs the token", () => {
          const key = jwk();
          const subject = token();
          subject.signBang({ algorithm: ["RS256", "RS512"], key });

          expect(
            new EncodedToken(subject.jwt()).isValidSignature({
              algorithm: "RS256",
              key: key.verifyKey(),
            }),
          ).toBe(true);
        });
      });

      describe("with mismatching algorithm provided in sign call", () => {
        it("signs the token", () => {
          expect(() => token().signBang({ algorithm: ["RS384", "RS512"], key: jwk() })).toThrow(
            new EncodeError(
              "Provided JWKs do not support one of the specified algorithms: RS384, RS512",
            ),
          );
        });
      });
    });

    describe("when string key is given but not algorithm", () => {
      // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (the VM's arity check).
      it.skip("raises an error", () => {});
    });
  });

  describe("when EC JWK is given as key", () => {
    it("signs the token", () => {
      const jwk = new EC(testPkey("ec384-private.pem"));
      const subject = token();
      subject.signBang({ key: jwk, algorithm: [] });

      expect(new EncodedToken(subject.jwt()).isValidSignature({ algorithm: [], key: jwk })).toBe(
        true,
      );
    });
  });

  describe("#jwt", () => {
    describe("when token is signed", () => {
      it("returns a signed and encoded token", () => {
        const subject = token();
        subject.signBang({ algorithm: "HS256", key: "secret" });

        expect(subject.jwt()).toBe(
          "eyJhbGciOiJIUzI1NiJ9.eyJwYXkiOiJsb2FkIn0.UEhDY1Qlj29ammxuVRA_-gBah4qTy5FngIWg0yEAlC0",
        );
        expect(JWT.decode(subject.jwt(), "secret", true, { algorithm: "HS256" })).toEqual([
          { pay: "load" },
          { alg: "HS256" },
        ]);
      });
    });

    describe("when token is not signed", () => {
      it("returns a signed and encoded token", () => {
        expect(() => token().jwt()).toThrow(EncodeError);
      });
    });

    describe("when alg is given in header", () => {
      it("returns a signed and encoded token", () => {
        header = { alg: "HS123" };
        const subject = token();
        header = {};
        subject.signBang({ algorithm: "HS256", key: "secret" });

        expect(new EncodedToken(subject.jwt()).header).toEqual({ alg: "HS123" });
      });
    });
  });

  describe("#detach_payload!", () => {
    describe("before token is signed", () => {
      it("detaches the payload", () => {
        const subject = token();
        subject.detachPayloadBang();
        subject.signBang({ algorithm: "HS256", key: "secret" });
        expect(subject.jwt()).toBe(
          "eyJhbGciOiJIUzI1NiJ9..UEhDY1Qlj29ammxuVRA_-gBah4qTy5FngIWg0yEAlC0",
        );
      });
    });

    describe("after the token has been rendered", () => {
      const rendered = () => {
        const subject = token();
        subject.signBang({ algorithm: "HS256", key: "secret" });
        subject.jwt();
        return subject;
      };

      it("detaches the payload", () => {
        const subject = rendered();
        subject.detachPayloadBang();
        expect(subject.jwt()).toBe(
          "eyJhbGciOiJIUzI1NiJ9..UEhDY1Qlj29ammxuVRA_-gBah4qTy5FngIWg0yEAlC0",
        );
      });

      it("detaches the payload from #to_s", () => {
        const subject = rendered();
        subject.detachPayloadBang();
        expect(subject.toString()).toBe(
          "eyJhbGciOiJIUzI1NiJ9..UEhDY1Qlj29ammxuVRA_-gBah4qTy5FngIWg0yEAlC0",
        );
      });

      it("keeps the encoded payload available", () => {
        const subject = rendered();
        subject.detachPayloadBang();
        expect(subject.encodedPayload()).toBe("eyJwYXkiOiJsb2FkIn0");
      });
    });
  });

  describe("#verify_claims!", () => {
    describe("when required_claims is passed", () => {
      it("raises error", () => {
        expect(() => token().verifyClaimsBang({ required: ["exp"] })).toThrow(
          new MissingRequiredClaim("Missing required claim exp"),
        );
      });
    });
  });

  describe("#valid_claims?", () => {
    describe("exp claim", () => {
      const expired = () =>
        new Token({ payload: { exp: Math.floor(Date.now() / 1000) - 10, pay: "load" } });

      describe("when claim is valid", () => {
        it("returns true", () => {
          expect(expired().isValidClaims({ exp: { leeway: 1000 } })).toBe(true);
        });
      });

      describe("when claim is invalid", () => {
        it("returns true", () => {
          expect(expired().isValidClaims("exp")).toBe(false);
        });
      });
    });
  });

  describe("#claim_errors", () => {
    describe("exp claim", () => {
      const expired = () =>
        new Token({ payload: { exp: Math.floor(Date.now() / 1000) - 10, pay: "load" } });

      describe("when claim is valid", () => {
        it("returns empty array", () => {
          expect(expired().claimErrors({ exp: { leeway: 1000 } })).toBeEmpty();
        });
      });

      describe("when claim is invalid", () => {
        it("returns array with error objects", () => {
          expect(
            expired()
              .claimErrors("exp")
              .map((e) => e.message),
          ).toEqual(["Signature has expired"]);
        });
      });
    });
  });
});
