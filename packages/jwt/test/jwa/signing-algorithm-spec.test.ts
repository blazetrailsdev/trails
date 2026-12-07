import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import {
  EncodeError,
  IncorrectAlgorithm,
  JWT,
  SigningAlgorithm,
  VerificationError,
  VerificationKeyError,
} from "../../lib/jwt.js";

type Options = { signature?: string; alg?: string };
type CustomAlgorithm = new (options?: Options) => SigningAlgorithm;

const payload = { user_id: "some@user.tld" };
const expectedToken =
  "eyJhbGciOiJjdXN0b20ifQ.eyJ1c2VyX2lkIjoic29tZUB1c2VyLnRsZCJ9.Y3VzdG9tX3NpZ25hdHVyZQ";

const customAlgorithm = (before: (klass: { prototype: object }) => void = () => {}) => {
  class Custom {
    _alg: string;
    signature: string;

    constructor({ signature = "custom_signature", alg = "custom" }: Options = {}) {
      this.signature = signature;
      this._alg = alg;
    }

    sign(..._args: unknown[]): string {
      return this.signature;
    }

    verify({ signature }: { data: unknown; signature: unknown; verificationKey: unknown }) {
      return new TextDecoder().decode(signature as Uint8Array) === this.signature;
    }
  }
  before(Custom);
  include(Custom, SigningAlgorithm);
  return Custom as unknown as CustomAlgorithm;
};

const encode = (klass: CustomAlgorithm) =>
  JWT.encode(payload, "secret", new klass() as unknown as string);

describe("JWT::JWA::SigningAlgorithm", () => {
  it("can be used for encoding", () => {
    expect(encode(customAlgorithm())).toBe(expectedToken);
  });

  it("can be used for decoding", () => {
    const klass = customAlgorithm();
    expect(JWT.decode(encode(klass), "secret", true, { algorithm: new klass() })).toEqual([
      payload,
      { alg: "custom" },
    ]);
  });

  describe("when multiple custom algorithms are given for decoding", () => {
    it("tries until the first match", () => {
      const klass = customAlgorithm();
      expect(
        JWT.decode(encode(klass), "secret", true, {
          algorithms: [new klass({ signature: "not_this" }), new klass()],
        }),
      ).toEqual([payload, { alg: "custom" }]);
    });
  });

  describe("when class has custom header method", () => {
    it("uses the provided header", () => {
      const klass = customAlgorithm((k) => {
        Object.defineProperty(k.prototype, "header", {
          value(this: SigningAlgorithm, ..._args: unknown[]) {
            return { alg: this.alg, foo: "bar" };
          },
        });
      });
      expect(JWT.decode(encode(klass), "secret", true, { algorithm: new klass() })).toEqual([
        payload,
        { alg: "custom", foo: "bar" },
      ]);
    });
  });

  describe("when class is not utilizing the ::JWT::JWA::SigningAlgorithm module", () => {
    it("raises an error", () => {
      class Custom {
        alg: string;
        signature: string;

        constructor({ signature = "custom_signature", alg = "custom" }: Options = {}) {
          this.signature = signature;
          this.alg = alg;
        }

        header(..._args: unknown[]) {
          return { alg: this.alg, foo: "bar" };
        }

        sign(..._args: unknown[]): string {
          return this.signature;
        }

        verify(..._args: unknown[]): boolean {
          return true;
        }
      }

      expect(() => encode(Custom as unknown as CustomAlgorithm)).toThrow(
        new ArgumentError("Custom algorithms are required to include JWT::JWA::SigningAlgorithm"),
      );
    });
  });

  describe("when alg is not matching", () => {
    it("fails the validation process", () => {
      const klass = customAlgorithm();
      expect(() =>
        JWT.decode(encode(klass), "secret", true, {
          algorithms: new klass({ alg: "not_a_match" }),
        }),
      ).toThrow(new IncorrectAlgorithm("Expected a different algorithm"));
    });
  });

  describe("when signature is not matching", () => {
    it("fails the validation process", () => {
      const klass = customAlgorithm();
      expect(() =>
        JWT.decode(encode(klass), "secret", true, {
          algorithms: new klass({ signature: "not_a_match" }),
        }),
      ).toThrow(new VerificationError("Signature verification failed"));
    });
  });

  describe("when #sign method is missing", () => {
    const klass = () =>
      customAlgorithm((k) => {
        delete (k.prototype as { sign?: unknown }).sign;
      });

    it("raises an error on encoding", () => {
      expect(() => encode(klass())).toThrow(
        expect.objectContaining({
          constructor: EncodeError,
          message: expect.stringMatching(/missing the sign method/),
        }),
      );
    });

    it("allows decoding", () => {
      const k = klass();
      expect(JWT.decode(expectedToken, "secret", true, { algorithm: new k() })).toEqual([
        payload,
        { alg: "custom" },
      ]);
    });
  });

  describe("when #verify method is missing", () => {
    const klass = () =>
      customAlgorithm((k) => {
        delete (k.prototype as { verify?: unknown }).verify;
      });

    it("can be used for encoding", () => {
      expect(encode(klass())).toBe(expectedToken);
    });

    it("raises error on decoding", () => {
      const k = klass();
      expect(() => JWT.decode(expectedToken, "secret", true, { algorithm: new k() })).toThrow(
        expect.objectContaining({
          constructor: VerificationKeyError,
          message: expect.stringMatching(/missing the verify method/),
        }),
      );
    });
  });
});
