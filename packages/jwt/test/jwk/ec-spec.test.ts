import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { PointError } from "@blazetrails/ruby-compat/openssl-pkey-ec";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { JWT } from "../../lib/jwt.js";
import { JWKError, VerificationKeyError } from "../../lib/error.js";
import { EC } from "../../lib/jwk/ec.js";

type PKeyEC = InstanceType<typeof OpenSSL.PKey.EC>;

const testPkey = (name: string): PKeyEC =>
  OpenSSL.PKey.read(
    readFileSync(join(import.meta.dirname, "..", "fixtures", "keys", name), "utf8"),
  );

const withoutD = (params: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(params).filter(([k]) => k !== "d"));

describe("JWT::JWK::EC", () => {
  const ecKey = testPkey("ec384-private.pem");

  describe(".new", () => {
    describe("when a keypair with both keys given", () => {
      it("creates an instance of the class", () => {
        const subject = new EC(ecKey);
        expect(subject).toBeInstanceOf(EC);
        expect(subject.isPrivate()).toBe(true);
      });
    });

    describe("when a keypair with only public key is given", () => {
      it("creates an instance of the class", () => {
        const subject = new EC(testPkey("ec256-public.pem"));
        expect(subject).toBeInstanceOf(EC);
        expect(subject.isPrivate()).toBe(false);
      });
    });

    describe("when a number is given", () => {
      it("raises an argument error", () => {
        expect(() => new EC(1234)).toThrow(
          new ArgumentError("key must be of type OpenSSL::PKey::EC or Hash with key parameters"),
        );
      });
    });

    describe("when EC with unsupported curve is given", () => {
      it("raises an error", () => {
        expect(() => new EC(OpenSSL.PKey.EC.generate("prime239v2"))).toThrow(
          new JWKError("Unsupported curve 'prime239v2'"),
        );
      });
    });
  });

  describe("#keypair", () => {
    it("returns the key", () => {
      expect(new EC(ecKey).keypair()).toBe(ecKey);
    });
  });

  describe("#public_key", () => {
    it("returns the key", () => {
      expect(new EC(ecKey).publicKey()).toBe(ecKey);
    });
  });

  describe("#export", () => {
    describe("when keypair with private key is exported", () => {
      it("returns a hash with the both parts of the key", () => {
        const subject = new EC(ecKey, null).export();
        expect(subject).toBeTypeOf("object");
        expect(subject).toInclude("kty", "kid", "x", "y");
      });
    });

    describe("when keypair with public key is exported", () => {
      it("returns a hash with the public parts of the key", () => {
        const subject = new EC(testPkey("ec256-public.pem"), null).export();
        expect(subject).toBeTypeOf("object");
        expect(subject).toInclude("kty", "kid", "x", "y");

        expect(subject).not.toInclude("d");
      });

      describe('when a custom "kid" is provided', () => {
        it("exports it", () => {
          const subject = new EC(testPkey("ec256-public.pem"), "custom_key_identifier").export();
          expect(subject.kid).toBe("custom_key_identifier");
        });
      });
    });

    describe("when private key is requested", () => {
      it("returns a hash with the both parts of the key", () => {
        const subject = new EC(ecKey).export({ includePrivate: true });
        expect(subject).toBeTypeOf("object");
        expect(subject).toInclude("kty", "kid", "x", "y");

        expect(subject).toInclude("d");
      });
    });

    describe("when a common parameter is given", () => {
      it("returns a hash including the common parameter", () => {
        const subject = new EC(ecKey, { use: "sig" }).export();
        expect(subject).toInclude("use");
      });
    });
  });

  describe("#verify", () => {
    const data = "data_to_sign";

    describe("when jwk is missing the alg parameter", () => {
      describe("when the signature is valid", () => {
        it("returns true", () => {
          const jwk = new EC(ecKey);
          const signature = jwk.sign({ data });
          expect(jwk.verify({ data, signature })).toBe(true);
        });
      });
    });

    describe("when jwk has alg parameter", () => {
      describe("when the signature is valid", () => {
        it("returns true", () => {
          const jwk = new EC(ecKey, { alg: "ES384" });
          const signature = jwk.sign({ data });
          expect(jwk.verify({ data, signature })).toBe(true);
        });
      });

      describe("when the signature is invalid", () => {
        it("returns false", () => {
          const jwk = new EC(ecKey, { alg: "ES384" });
          expect(jwk.verify({ data, signature: "invalid" })).toBe(false);
        });
      });
    });

    describe("when the jwk has an invalid alg header", () => {
      it("raises JWT::VerificationKeyError", () => {
        const rsa = new EC(ecKey, { alg: "INVALID" });
        expect(() => rsa.verify({ data, signature: "signature" })).toThrow(
          new VerificationKeyError("Algorithm not supported"),
        );
      });
    });

    describe("when the jwk has none as the alg parameter", () => {
      it("raises JWT::JWKError", () => {
        const rsa = new EC(ecKey, { alg: "none" });
        expect(() => rsa.verify({ data, signature: "signature" })).toThrow(
          new JWKError("none algorithm usage not supported via JWK"),
        );
      });
    });

    describe("when the jwk has HS256 as the alg parameter", () => {
      it("raises JWT::VerificationKeyError", () => {
        const rsa = new EC(ecKey, { alg: "HS256" });
        expect(() => rsa.verify({ data, signature: "signature" })).toThrow(
          new VerificationKeyError("HMAC key expected to be a String"),
        );
      });
    });
  });

  describe(".to_openssl_curve", () => {
    describe("when a valid curve name is given", () => {
      it("returns the corresponding OpenSSL curve name", () => {
        expect(EC.toOpensslCurve("P-256")).toBe("prime256v1");
        expect(EC.toOpensslCurve("P-384")).toBe("secp384r1");
        expect(EC.toOpensslCurve("P-521")).toBe("secp521r1");
        expect(EC.toOpensslCurve("P-256K")).toBe("secp256k1");
        expect(EC.toOpensslCurve("secp256k1")).toBe("secp256k1");
      });
    });

    describe("when an invalid curve name is given", () => {
      it("raises an error", () => {
        expect(() => EC.toOpensslCurve("invalid-curve")).toThrow(
          new JWKError("Invalid curve provided"),
        );
      });
    });
  });

  describe(".import", () => {
    for (const crv of ["P-256", "P-384", "P-521", "P-256K"]) {
      describe(`when crv=${crv}`, () => {
        const openSslCurve = EC.toOpensslCurve(crv);
        const ecKey = OpenSSL.PKey.EC.generate(openSslCurve);

        describe("when keypair is private", () => {
          it("returns a private key", () => {
            const exportedKey = new EC(ecKey).export({ includePrivate: true });
            const subject = EC.import(exportedKey);
            expect(subject.isPrivate()).toBe(true);
            expect(subject).toBeInstanceOf(EC);

            expect(subject.export()).toEqual(withoutD(exportedKey));

            expect(subject.export({ includePrivate: true })).toEqual(exportedKey);
          });

          describe('with a custom "kid" value', () => {
            it('imports that "kid" value', () => {
              const exportedKey = {
                ...new EC(ecKey).export({ includePrivate: true }),
                kid: "custom_key_identifier",
              };
              expect(EC.import(exportedKey).kid()).toBe("custom_key_identifier");
            });
          });
        });

        describe("when keypair is public", () => {
          describe("returns a public key", () => {
            it("returns a hash with the public parts of the key", () => {
              const exportedKey = new EC(testPkey("ec256-public.pem")).export();
              const subject = EC.import(exportedKey);
              expect(subject).toBeInstanceOf(EC);
              expect(subject.isPrivate()).toBe(false);
              expect(subject.export()).toEqual(exportedKey);
            });
          });
        });
      });

      describe("with missing 0-byte at the start of EC coordinates", () => {
        const exampleKeysets = [
          '{"kty":"EC","crv":"P-256","x":"0Nv5IKAlkvXuAKmOmFgmrwXKR7qGePOzu_7RXg5msw","y":"FqnPSNutcjfvXNlufwb7nLJuUEnBkbMdZ3P79nY9c3k"}',
          '{"kty":"EC","crv":"P-256","x":"xGjPg-7meZamM_yfkGeBUB2eJ5c82Y8vQdXwi5cVGw","y":"9FwKAuJacVyEy71yoVn1u1ETsQoiwF7QfkfXURGxg14"}',
          '{"kty":"EC","crv":"P-256","x":"yTvy0bwt5s29mIg1DMq-IjZH4pDgZIN9keEEaSuWZhk","y":"a0nrmd8qz8jpZDgpY82Rgv3vZ5xiJuiAoMIuRlGnaw"}',
          '{"kty":"EC","crv":"P-256","x":"yJen7AW4lLUTMH4luDj0wlMNSGCuOBB5R-ZoxlAU_g","y":"aMbA-M6ORHePSatiPVz_Pzu7z2XRnKMzK-HIscpfud8"}',
          '{"kty":"EC","crv":"P-256","x":"p_D00Z1ydC7mBIpSKPUUrzVzY9Fr5NMhhGfnf4P9guw","y":"lCqM3B_s04uhm7_91oycBvoWzuQWJCbMoZc46uqHXA"}',
          '{"kty":"EC","crv":"P-256","x":"hKS-vxV1bvfZ2xOuHv6Qt3lmHIiArTnhWac31kXw3w","y":"f_UWjrTpmq_oTdfss7YJ-9dEiYw_JC90kwAE-y0Yu-w"}',
          '{"kty":"EC","crv":"P-256","x":"3W22hN16OJN1XPpUQuCxtwoBRlf-wGyBNIihQiTmSdI","y":"eUaveaPQ4CpyfY7sfCqEF1DCOoxHdMpPHW15BmUF0w"}',
          '{"kty":"EC","crv":"P-256","x":"oq_00cGL3SxUZTA-JvcXALhfQya7elFuC7jcJScN7Bs","y":"1nNPIinv_gQiwStfx7vqs7Vt_MSyzoQDy9sCnZlFfg"}',
          '{"crv":"P-521","kty":"EC","x":"AMNQr/q+YGv4GfkEjrXH2N0+hnGes4cCqahJlV39m3aJpqSK+uiAvkRE5SDm2bZBc3YHGzhDzfMTUpnvXwjugUQP","y":"fIwouWsnp44Fjh2gBmO8ZafnpXZwLOCoaT5itu/Q4Z6j3duRfqmDsqyxZueDA3Gaac2LkbWGplT7mg4j7vCuGsw="}',
        ];

        it("prepends a 0-byte to either X or Y coordinate so that the keys decode correctly", () => {
          for (const keysetJson of exampleKeysets) {
            const jwk = EC.import(JSON.parse(keysetJson));
            expect(jwk).toBeInstanceOf(EC);
          }
        });
      });
    }

    describe("when crv is the RFC 8812 name secp256k1", () => {
      const ecKey = OpenSSL.PKey.EC.generate("secp256k1");
      const params = (): Record<string, unknown> => ({
        ...new EC(ecKey).export({ includePrivate: true }),
        crv: "secp256k1",
      });

      it("imports the key and keeps the given curve name", () => {
        const p = params();
        const subject = EC.import(p);
        expect(subject.isPrivate()).toBe(true);
        expect(subject.verifyKey().group.curveName).toBe("secp256k1");
        expect(subject.export({ includePrivate: true })).toEqual(p);
      });

      // BLOCKED: jwt-decode-claims-port
      it.skip("verifies an ES256K token", () => {
        const p = params();
        const subject = EC.import(p);
        const token = JWT.encode({ sub: "1" }, ecKey, "ES256K", { kid: subject.kid() });
        const jwks = { keys: [withoutD(p)] };

        // @ts-expect-error TS2339: JWT.decode arrives with jwt-decode-claims-port.
        const [payload] = JWT.decode(token, null, true, { algorithms: ["ES256K"], jwks });
        expect(payload).toEqual({ sub: "1" });
      });
    });

    describe("when the coordinates are not a point on the given curve", () => {
      const ecKey = OpenSSL.PKey.EC.generate("prime256v1");
      const publicParams = (): Record<string, unknown> => new EC(ecKey).export();

      const cases: Record<string, (params: Record<string, unknown>) => Record<string, unknown>> = {
        "the curve does not match the coordinates": (params) => ({ ...params, crv: "P-384" }),
        "the point is not on the curve": (params) => ({ ...params, y: params.x }),
      };
      for (const [description, invalidate] of Object.entries(cases)) {
        describe(`when ${description}`, () => {
          it("raises a JWT::JWKError when the key is used", () => {
            const jwk = EC.import(invalidate(publicParams()));
            for (const call of [() => jwk.verifyKey(), () => jwk.isPrivate(), () => jwk.export()]) {
              let error: unknown;
              expect(() => {
                try {
                  call();
                } catch (e) {
                  error = e;
                  throw e;
                }
              }).toThrow(/Invalid EC point for curve/);
              expect((error as Error).cause).toBeInstanceOf(PointError);
            }
          });

          // BLOCKED: jwt-decode-claims-port
          it.skip("raises a JWT::JWKError when decoding with a JWKS", () => {
            const token = JWT.encode({ sub: "1" }, ecKey, "ES256", { kid: "ec-key" });
            const jwks = { keys: [{ ...invalidate(publicParams()), kid: "ec-key" }] };

            expect(() =>
              // @ts-expect-error TS2339: JWT.decode arrives with jwt-decode-claims-port.
              JWT.decode(token, null, true, { algorithms: ["ES256"], jwks }),
            ).toThrow(/Invalid EC point for curve/);
          });
        });
      }
    });
  });
});
