import { readFileSync } from "node:fs";
import { join } from "node:path";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Base64,
  Base64DecodeError,
  EncodeError,
  ImmatureSignature,
  ClaimValidationError,
  IncorrectAlgorithm,
  InvalidAudError,
  InvalidIatError,
  InvalidIssuerError,
  InvalidJtiError,
  InvalidSubError,
  JWA,
  JWT,
  MalformedTokenError,
  MissingRequiredClaim,
  SignatureError,
  Token,
  VerificationError,
  VerificationKeyError,
  X5cKeyFinder,
} from "../lib/jwt.js";

type Payload = Record<string, unknown>;

const testPkey = <T = InstanceType<typeof OpenSSL.PKey.RSA>>(name: string): T =>
  OpenSSL.PKey.read(readFileSync(join(import.meta.dirname, "fixtures", "keys", name), "utf8")) as T;

const raisedWith = (klass: new (message: string) => Error, message: RegExp) =>
  expect.toSatisfy((e) => e instanceof klass && message.test(e.message));
const startsWithMe = (iss: string) => iss.startsWith("me");

describe("JWT", () => {
  const payload: Payload = { user_id: "some@user.tld" };
  const secret = "My$ecretK3y";
  const rsaPrivate = testPkey("rsa-2048-private.pem");
  const rsaPublic = testPkey("rsa-2048-public.pem");

  describe("alg: NONE", () => {
    const alg = "none";
    const encodedToken = "eyJhbGciOiJub25lIn0.eyJ1c2VyX2lkIjoic29tZUB1c2VyLnRsZCJ9.";

    it("should generate a valid token", () => {
      const token = JWT.encode(payload, null, alg);

      expect(token).toBe(encodedToken);
    });

    describe("decoding without verification", () => {
      it("should decode a valid token", () => {
        const [jwtPayload, header] = JWT.decode(encodedToken, null, false);

        expect(header["alg"]).toBe(alg);
        expect(jwtPayload).toEqual(payload);
      });
    });

    describe("decoding with verification", () => {
      describe("without specifying the none algorithm", () => {
        it("should fail to decode the token", () => {
          expect(() => JWT.decode(encodedToken, null, true)).toThrow(IncorrectAlgorithm);
        });
      });

      describe("specifying the none algorithm", () => {
        describe("when the claims are valid", () => {
          it("should decode the token", () => {
            const [jwtPayload, header] = JWT.decode(encodedToken, null, true, {
              algorithms: "none",
            });

            expect(header["alg"]).toBe("none");
            expect(jwtPayload).toEqual(payload);
          });
        });

        describe("when the claims are invalid", () => {
          it("should fail to decode the token", () => {
            const encodedToken = JWT.encode({ exp: 0 }, null, "none");
            expect(() => JWT.decode(encodedToken, null, true)).toThrow(IncorrectAlgorithm);
          });
        });
      });
    });
  });

  Object.entries({
    HS256:
      "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoic29tZUB1c2VyLnRsZCJ9.kWOVtIOpWcG7JnyJG0qOkTDbOy636XrrQhMm_8JrRQ8",
    HS384:
      "eyJhbGciOiJIUzM4NCJ9.eyJ1c2VyX2lkIjoic29tZUB1c2VyLnRsZCJ9.VuV4j4A1HKhWxCNzEcwc9qVF3frrEu-BRLzvYPkbWO0LENRGy5dOiBQ34remM3XH",
    HS512:
      "eyJhbGciOiJIUzUxMiJ9.eyJ1c2VyX2lkIjoic29tZUB1c2VyLnRsZCJ9.8zNtCBTJIZTHpZ-BkhR-6sZY1K85Nm5YCKqV3AxRdsBJDt_RR-REH2db4T3Y0uQwNknhrCnZGvhNHrvhDwV1kA",
  }).forEach(([alg, encodedToken]) => {
    describe(`alg: ${alg}`, () => {
      it("should generate a valid token", () => {
        const token = JWT.encode(payload, secret, alg);

        expect(token).toBe(encodedToken);
      });

      it("should decode a valid token", () => {
        const [jwtPayload, header] = JWT.decode(encodedToken, secret, true, { algorithm: alg });

        expect(header["alg"]).toBe(alg);
        expect(jwtPayload).toEqual(payload);
      });

      it("wrong secret should raise JWT::VerificationError", () => {
        expect(() => JWT.decode(encodedToken, "wrong_secret", true, { algorithm: alg })).toThrow(
          VerificationError,
        );
      });

      it("wrong secret and verify = false should not raise an error", () => {
        expect(() => JWT.decode(encodedToken, "wrong_secret", false)).not.toThrow();
      });
    });
  });

  Object.entries({
    RS256:
      "eyJhbGciOiJSUzI1NiJ9.eyJ1c2VyX2lkIjoic29tZUB1c2VyLnRsZCJ9.eSXvWP4GViiwUALj_-qTxU68I1oM0XjgDsCZBBUri2Ghh9d75QkVDoZ_v872GaqunN5A5xcnBK0-cOq-CR6OwibgJWfOt69GNzw5RrOfQ2mz3QI3NYEq080nF69h8BeqkiaXhI24Q51joEgfa9aj5Y-oitLAmtDPYTm7vTcdGufd6AwD3_3jajKBwkh0LPSeMtbe_5EyS94nFoEF9OQuhJYjUmp7agsBVa8FFEjVw5jEgVqkvERSj5hSY4nEiCAomdVxIKBfykyi0d12cgjhI7mBFwWkPku8XIPGZ7N8vpiSLdM68BnUqIK5qR7NAhtvT7iyLFgOqhZNUQ6Ret5VpQ",
    RS384:
      "eyJhbGciOiJSUzM4NCJ9.eyJ1c2VyX2lkIjoic29tZUB1c2VyLnRsZCJ9.Sfgk56moPghtsjaP4so6tOy3I553mgwX-5gByMC6dX8lpeWgsxSeAd_K8IyO7u4lwYOL0DSftnqO1HEOuN1AKyBbDvaTXz3u2xNA2x4NYLdW4AZA6ritbYcKLO5BHTXw5ueMbtA1jjGXP0zI_aK2iJTMBmB8SCF88RYBUH01Tyf4PlLj98pGL-v3prZd6kZkIeRJ3326h04hslcB5HQKmgeBk24QNLIoIC-CD329HPjJ7TtGx01lj-ehTBnwVbBGzYFAyoalV5KgvL_MDOfWPr1OYHnR5s_Fm6_3Vg4u6lBljvHOrmv4Nfx7d8HLgbo8CwH4qn1wm6VQCtuDd-uhRg",
    RS512:
      "eyJhbGciOiJSUzUxMiJ9.eyJ1c2VyX2lkIjoic29tZUB1c2VyLnRsZCJ9.LIIAUEuCkGNdpYguOO5LoW4rZ7ED2POJrB0pmEAAchyTdIK4HKh1jcLxc6KyGwZv40njCgub3y72q6vcQTn7oD0zWFCVQRIDW1911Ii2hRNHuigiPUnrnZh1OQ6z65VZRU6GKs8omoBGU9vrClBU0ODqYE16KxYmE_0n4Xw2h3D_L1LF0IAOtDWKBRDa3QHwZRM9sHsHNsBuD5ye9KzDYN1YALXj64LBfA-DoCKfpVAm9NkRPOyzjR2X2C3TomOSJgqWIVHJucudKDDAZyEbO4RA5pI-UFYy1370p9bRajvtDyoBuLDCzoSkMyQ4L2DnLhx5CbWcnD7Cd3GUmnjjTA",
  }).forEach(([alg, encodedToken]) => {
    describe(`alg: ${alg}`, () => {
      it("should generate a valid token", () => {
        const token = JWT.encode(payload, rsaPrivate, alg);

        expect(token).toBe(encodedToken);
      });

      it("should decode a valid token", () => {
        const [jwtPayload, header] = JWT.decode(encodedToken, rsaPublic, true, { algorithm: alg });

        expect(header["alg"]).toBe(alg);
        expect(jwtPayload).toEqual(payload);
      });

      it("should decode a valid token using algorithm hash string key", () => {
        const [jwtPayload, header] = JWT.decode(encodedToken, rsaPublic, true, { algorithm: alg });

        expect(header["alg"]).toBe(alg);
        expect(jwtPayload).toEqual(payload);
      });

      it("wrong key should raise JWT::VerificationError", () => {
        const key = testPkey("rsa-2048-wrong-public.pem");

        expect(() => JWT.decode(encodedToken, key, true, { algorithm: alg })).toThrow(
          VerificationError,
        );
      });

      it("wrong key and verify = false should not raise an error", () => {
        const key = testPkey("rsa-2048-wrong-public.pem");

        expect(() => JWT.decode(encodedToken, key, false)).not.toThrow();
      });
    });
  });

  ["ES256", "ES384", "ES512", "ES256K"].forEach((alg) => {
    describe(`alg: ${alg}`, () => {
      type EC = InstanceType<typeof OpenSSL.PKey.EC>;
      const privateKey = testPkey<EC>(`ec${alg.slice(2).toLowerCase()}-private.pem`);
      const publicKey = testPkey<EC>(`ec${alg.slice(2).toLowerCase()}-public.pem`);
      const encodedToken = () => JWT.encode(payload, privateKey, alg);
      const wrongKey = () => OpenSSL.PKey.EC.generate(privateKey.group.curveName);

      it("should generate a valid token", () => {
        const [header, body, signature] = encodedToken().split(".");

        expect(header).toBe(Base64.urlEncode(JSON.stringify({ alg })));
        expect(body).toBe(Base64.urlEncode(JSON.stringify(payload)));
        expect(signature).not.toHaveLength(0);
      });

      it("should decode a valid token", () => {
        const [jwtPayload, header] = JWT.decode(encodedToken(), publicKey, true, {
          algorithm: alg,
        });

        expect(header["alg"]).toBe(alg);
        expect(jwtPayload).toEqual(payload);
      });

      it("wrong key should raise JWT::VerificationError", () => {
        expect(() => JWT.decode(encodedToken(), wrongKey(), true, { algorithm: alg })).toThrow(
          VerificationError,
        );
      });

      it("wrong key and verify = false should not raise an error", () => {
        expect(() => JWT.decode(encodedToken(), wrongKey(), false)).not.toThrow();
      });
    });
  });

  ["PS256", "PS384", "PS512"].forEach((alg) => {
    describe(`alg: ${alg}`, () => {
      const encodedToken = () => JWT.encode(payload, rsaPrivate, alg);
      const wrongKey = () => testPkey("rsa-2048-wrong-public.pem");

      it("should generate a valid token", () => {
        const token = encodedToken();

        const [header, body, signature] = token.split(".");

        expect(header).toBe(Base64.urlEncode(JSON.stringify({ alg })));
        expect(body).toBe(Base64.urlEncode(JSON.stringify(payload)));

        const translatedAlg = alg.replaceAll("PS", "sha");
        const validSignature = rsaPublic.verifyPss(
          translatedAlg,
          Base64.urlDecode(signature),
          [header, body].join("."),
          { saltLength: "auto", mgf1Hash: translatedAlg },
        );
        expect(validSignature).toBe(true);
      });

      it("should decode a valid token", () => {
        const [jwtPayload, header] = JWT.decode(encodedToken(), rsaPublic, true, {
          algorithm: alg,
        });

        expect(header["alg"]).toBe(alg);
        expect(jwtPayload).toEqual(payload);
      });

      it("wrong key should raise JWT::VerificationError", () => {
        expect(() => JWT.decode(encodedToken(), wrongKey(), true, { algorithm: alg })).toThrow(
          VerificationError,
        );
      });

      it("wrong key and verify = false should not raise an error", () => {
        expect(() => JWT.decode(encodedToken(), wrongKey(), false)).not.toThrow();
      });
    });
  });

  describe("Invalid", () => {
    it("invalid algorithm should raise EncodeError", () => {
      expect(() => JWT.encode(payload, "secret", "HS255")).toThrow(EncodeError);
    });

    it('raises "No verification key available" error', () => {
      const token = JWT.encode({}, "foo");
      expect(() => JWT.decode(token, null, true)).toThrow(
        new SignatureError("No verification key available"),
      );
    });

    it("ECDSA curve_name mismatch should raise JWT::EncodeError when encoding", () => {
      const key = OpenSSL.PKey.EC.generate("secp256k1");

      expect(() => JWT.encode(payload, key, "ES256")).toThrow(
        new EncodeError("payload algorithm is ES256 but ES256K signing key was provided"),
      );
    });

    it("ECDSA curve_name mismatch should raise JWT::IncorrectAlgorithm when decoding", () => {
      const key = OpenSSL.PKey.EC.generate("secp256k1");
      const token = JWT.encode(
        payload,
        testPkey<InstanceType<typeof OpenSSL.PKey.EC>>("ec256-private.pem"),
        "ES256",
      );

      expect(() => JWT.decode(token, key, true, { algorithm: "ES256" })).toThrow(
        new IncorrectAlgorithm(
          "payload algorithm is ES256 but ES256K verification key was provided",
        ),
      );
    });
  });

  describe("Verify", () => {
    describe("when key given as an array with multiple possible keys", () => {
      const payload = { data: "data" };
      const secret = "hmac_secret";
      const token = () => JWT.encode(payload, secret, "HS256");

      it("should be able to verify signature when block returns multiple keys", () => {
        const decodedToken = JWT.decode(token(), null, true, { algorithm: "HS256" }, () => [
          "not_the_secret",
          secret,
        ]);
        expect(decodedToken[0]).toEqual(payload);
      });

      it("should be able to verify signature when multiple keys given as a parameter", () => {
        const decodedToken = JWT.decode(token(), ["not_the_secret", secret], true, {
          algorithm: "HS256",
        });
        expect(decodedToken[0]).toEqual(payload);
      });

      it("should fail if only invalid keys are given", () => {
        expect(() =>
          JWT.decode(token(), ["not_the_secret", "not_the_secret_2"], true, { algorithm: "HS256" }),
        ).toThrow(new VerificationError("Signature verification failed"));
      });

      it("should be able to verify signature when a key of another type comes first", () => {
        const decodedToken = JWT.decode(token(), [testPkey("ec256-private.pem"), secret], true, {
          algorithm: "HS256",
        });
        expect(decodedToken[0]).toEqual(payload);
      });

      it("should be able to verify signature when the block returns a key of another type first", () => {
        const decodedToken = JWT.decode(token(), null, true, { algorithm: "HS256" }, () => [
          testPkey("ec256-private.pem"),
          secret,
        ]);
        expect(decodedToken[0]).toEqual(payload);
      });

      it("should report the key of another type if no key matches", () => {
        expect(() =>
          JWT.decode(token(), [testPkey("ec256-private.pem"), "not_the_secret"], true, {
            algorithm: "HS256",
          }),
        ).toThrow(new VerificationKeyError("HMAC key expected to be a String"));
      });

      it("should be able to verify signature when an EC key on another curve comes first", () => {
        const es384Token = JWT.encode(payload, testPkey("ec384-private.pem"), "ES384");
        const keys = [testPkey("ec256-public.pem"), testPkey("ec384-public.pem")];

        expect(JWT.decode(es384Token, keys, true, { algorithm: "ES384" })[0]).toEqual(payload);
        expect(JWT.decode(es384Token, keys, true, { algorithms: ["ES256", "ES384"] })[0]).toEqual(
          payload,
        );
      });
    });

    describe("when a public key in PEM is one of the keys and HMAC is allowed", () => {
      const publicPem = rsaPrivate.publicKey.toPem();
      const algorithms = ["RS256", "HS256"];

      it("decodes an RS256 token", () => {
        const token = JWT.encode({ sub: "alice" }, rsaPrivate, "RS256");
        expect(
          JWT.decode(token, [publicPem, rsaPrivate.publicKey], true, { algorithms })[0],
        ).toEqual({ sub: "alice" });
      });

      for (const [arrangement, keys] of Object.entries({
        pem_first: [publicPem, rsaPrivate.publicKey],
        pem_last: [rsaPrivate.publicKey, publicPem],
        pem_only: publicPem,
      })) {
        it(`rejects an HS256 token signed with the PEM as the secret (${arrangement})`, () => {
          const signingInput = [{ alg: "HS256" }, { admin: true }]
            .map((part) => Base64.urlEncode(JSON.stringify(part)))
            .join(".");
          const signature = OpenSSL.HMAC.digest("SHA256", publicPem, signingInput);

          expect(() =>
            JWT.decode(`${signingInput}.${Base64.urlEncode(signature)}`, keys, true, {
              algorithms,
            }),
          ).toThrow(VerificationKeyError);
        });
      }
    });

    describe("when encoded payload is used to extract key through find_key", () => {
      type KeyPayload = Record<string, string>;

      it("should be able to find a key using the block passed to decode", () => {
        const keys: Record<string, string> = { secret };
        const token = JWT.encode({ key: "secret" }, secret, "HS256");

        expect(() =>
          JWT.decode(
            token,
            null,
            true,
            { algorithm: "HS256" },
            (_headers, payload) => keys[(payload as KeyPayload)["key"]],
          ),
        ).not.toThrow();
      });

      it("should be able to verify signature when block returns multiple keys", () => {
        const iss = "My_Awesome_Company";
        const issPayload = { data: "data", iss: iss };

        const secrets: Record<string, unknown> = { [iss]: ["hmac_secret2", secret] };

        const token = JWT.encode(issPayload, secret, "HS256");

        expect(() =>
          JWT.decode(
            token,
            null,
            true,
            { iss, verifyIss: true, algorithm: "HS256" },
            (_headers, payload) => secrets[(payload as KeyPayload)["iss"]],
          ),
        ).not.toThrow();
      });

      it("should be able to find a key using the block passed to decode with iss verification", () => {
        const iss = "My_Awesome_Company";
        const issPayload = { data: "data", iss: iss };

        const secrets: Record<string, unknown> = { [iss]: secret };

        const token = JWT.encode(issPayload, secret, "HS256");

        expect(() =>
          JWT.decode(
            token,
            null,
            true,
            { iss, verifyIss: true, algorithm: "HS256" },
            (_headers, payload) => secrets[(payload as KeyPayload)["iss"]],
          ),
        ).not.toThrow();
      });

      it("should be able to verify signature when block returns multiple keys with iss verification", () => {
        const iss = "My_Awesome_Company";
        const issPayload = { data: "data", iss: iss };

        const secrets: Record<string, unknown> = { [iss]: ["hmac_secret2", secret] };

        const token = JWT.encode(issPayload, secret, "HS256");

        expect(() =>
          JWT.decode(
            token,
            null,
            true,
            { iss, verifyIss: true, algorithm: "HS256" },
            (_headers, payload) => secrets[(payload as KeyPayload)["iss"]],
          ),
        ).not.toThrow();
      });

      it("should be able to find a key using a block with multiple issuers", () => {
        const iss = ["My_Awesome_Company1", "My_Awesome_Company2"];
        const issPayload = { data: "data", iss: iss[0] };

        const secrets: Record<string, unknown> = { [iss[0]]: secret, [iss[1]]: "hmac_secret2" };

        const token = JWT.encode(issPayload, secret, "HS256");

        expect(() =>
          JWT.decode(
            token,
            null,
            true,
            { iss, verifyIss: true, algorithm: "HS256" },
            (_headers, payload) => secrets[(payload as KeyPayload)["iss"]],
          ),
        ).not.toThrow();
      });

      it("should be able to verify signature when block returns multiple keys with multiple issuers", () => {
        const iss = ["My_Awesome_Company1", "My_Awesome_Company2"];
        const issPayload = { data: "data", iss: iss[0] };

        const secrets: Record<string, unknown> = {
          [iss[0]]: [secret, "hmac_secret1"],
          [iss[1]]: "hmac_secret2",
        };

        const token = JWT.encode(issPayload, secret, "HS256");

        expect(() =>
          JWT.decode(
            token,
            null,
            true,
            { iss, verifyIss: true, algorithm: "HS256" },
            (_headers, payload) => secrets[(payload as KeyPayload)["iss"]],
          ),
        ).not.toThrow();
      });
    });

    describe("algorithm", () => {
      it("should raise JWT::IncorrectAlgorithm on mismatch", () => {
        const token = JWT.encode(payload, secret, "HS256");

        expect(() => JWT.decode(token, secret, true, { algorithm: "HS384" })).toThrow(
          IncorrectAlgorithm,
        );

        expect(() => JWT.decode(token, secret, true, { algorithm: "HS256" })).not.toThrow();
      });

      it("should raise JWT::IncorrectAlgorithm on mismatch prior to kid public key network call", () => {
        const token = JWT.encode(payload, rsaPrivate, "RS256");

        expect(() =>
          JWT.decode(token, null, true, { algorithms: ["RS384"] }, (_, __) => undefined),
        ).toThrow(IncorrectAlgorithm);

        expect(() =>
          JWT.decode(token, null, true, { algorithms: ["RS384"] }, (_, __) => undefined),
        ).toThrow(IncorrectAlgorithm);
      });

      it("raises error when keyfinder does not find anything", () => {
        const token = JWT.encode(payload, "secret", "HS256");

        expect(() => JWT.decode(token, null, true, { algorithm: "HS256" }, () => null)).toThrow(
          new SignatureError("No verification key available"),
        );
      });

      it("should raise JWT::IncorrectAlgorithm when algorithms array does not contain algorithm", () => {
        const token = JWT.encode(payload, secret, "HS512");

        expect(() => JWT.decode(token, secret, true, { algorithms: ["HS384"] })).toThrow(
          IncorrectAlgorithm,
        );

        expect(() => JWT.decode(token, secret, true, { algorithms: ["HS384"] })).toThrow(
          IncorrectAlgorithm,
        );

        expect(() =>
          JWT.decode(token, secret, true, { algorithms: ["HS512", "HS384"] }),
        ).not.toThrow();

        expect(() =>
          JWT.decode(token, secret, true, { algorithms: ["HS512", "HS384"] }),
        ).not.toThrow();
      });

      describe("no algorithm provided", () => {
        it("should use the default decode algorithm", () => {
          const token = JWT.encode(payload, secret);

          const [jwtPayload, header] = JWT.decode(token, secret);

          expect(header["alg"]).toBe("HS256");
          expect(jwtPayload).toEqual(payload);
        });
      });

      describe("token is missing algorithm", () => {
        it("should raise JWT::IncorrectAlgorithm", () => {
          expect(() => JWT.decode("e30K.e30K.e30K")).toThrow(IncorrectAlgorithm);
        });

        describe("invalid header format", () => {
          it("should raise JWT::MalformedTokenError", () => {
            expect(() => JWT.decode("W10.e30K.e30K")).toThrow(MalformedTokenError);
          });
        });

        describe("invalid 2-segment header format", () => {
          it("should raise JWT::MalformedTokenError", () => {
            expect(() => JWT.decode("WyJIUzI1NiJd.e30K")).toThrow(
              new MalformedTokenError("Token header not a JSON object"),
            );
          });
        });

        describe("invalid 3-segment header format", () => {
          it("should raise JWT::MalformedTokenError when verifying", () => {
            expect(() =>
              JWT.decode("W10.e30K.e30K", "secret", true, { algorithm: "HS256" }),
            ).toThrow(new MalformedTokenError("Token header not a JSON object"));
          });

          it("should raise JWT::MalformedTokenError when not verifying", () => {
            expect(() => JWT.decode("W10.e30K.e30K", null, false)).toThrow(
              new MalformedTokenError("Token header not a JSON object"),
            );
          });
        });

        describe("2-segment token", () => {
          it("should raise JWT::IncorrectAlgorithm", () => {
            expect(() => JWT.decode("e30K.e30K.")).toThrow(IncorrectAlgorithm);
          });
        });
      });
    });

    describe("issuer claim", () => {
      const iss = "ruby-jwt-gem";
      const token = () => JWT.encode({ ...payload, iss }, secret);

      it("if verify_iss is set to false (default option) should not raise JWT::InvalidIssuerError", () => {
        expect(() => JWT.decode(token(), secret, true, { iss, algorithm: "HS256" })).not.toThrow();
      });

      describe("when verify_iss is set to true and no issues given", () => {
        it("does not raise", () => {
          expect(() =>
            JWT.decode(token(), secret, true, { verifyIss: true, algorithm: "HS256" }),
          ).not.toThrow();
        });
      });
    });

    describe("audience claim", () => {
      const token = () => JWT.encode(payload, secret);

      describe("when verify_aud is set to true and no audience given", () => {
        it("does not raise", () => {
          expect(() =>
            JWT.decode(token(), secret, true, { verifyAud: true, algorithm: "HS256" }),
          ).not.toThrow();
        });
      });
    });

    describe("when the payload is not a JSON object", () => {
      const decode = (payload: unknown, options: Record<string, unknown> = {}) => {
        const token = new Token({ payload });
        token.signBang({ algorithm: "HS256", key: secret });
        return JWT.decode(token.jwt(), secret, true, { algorithm: "HS256", ...options });
      };

      for (const payload of [["x"], 42, null, "string"]) {
        describe(`when the payload is ${rbInspect(payload)}`, () => {
          it("decodes the payload when no claim needs a JSON object", () => {
            expect(decode(payload)).toEqual([payload, { alg: "HS256" }]);
          });

          it("raises JWT::InvalidIssuerError when the issuer is verified", () => {
            expect(() => decode(payload, { verifyIss: true, iss: "me" })).toThrow(
              new InvalidIssuerError('Invalid issuer. Expected ["me"], received <none>'),
            );
          });

          it("raises JWT::InvalidAudError when the audience is verified", () => {
            expect(() => decode(payload, { verifyAud: true, aud: "me" })).toThrow(
              new InvalidAudError("Invalid audience. Expected me, received <none>"),
            );
          });

          it("raises JWT::InvalidSubError when the subject is verified", () => {
            expect(() => decode(payload, { verifySub: true, sub: "me" })).toThrow(
              new InvalidSubError("Invalid subject. Expected me, received <none>"),
            );
          });

          it("raises JWT::InvalidJtiError when the jti is verified", () => {
            expect(() => decode(payload, { verifyJti: true })).toThrow(
              new InvalidJtiError("Missing jti"),
            );
          });

          it("raises JWT::InvalidIssuerError without calling an issuer Proc", () => {
            expect(() => decode(payload, { verifyIss: true, iss: startsWithMe })).toThrow(
              raisedWith(InvalidIssuerError, /received <none>/),
            );
          });

          it("raises JWT::InvalidJtiError without calling a jti validator that takes the payload", () => {
            const verifyJti = (_jti: unknown, payload: Payload) => payload["iat"];
            expect(() => decode(payload, { verifyJti })).toThrow(
              new InvalidJtiError("Missing jti"),
            );
          });

          it("raises JWT::MissingRequiredClaim when a claim is required", () => {
            expect(() => decode(payload, { requiredClaims: ["exp"] })).toThrow(
              new MissingRequiredClaim("Missing required claim exp"),
            );
          });
        });
      }

      for (const [claim, verifyClaim] of [
        ["iss", "verifyIss"],
        ["aud", "verifyAud"],
        ["sub", "verifySub"],
      ]) {
        describe(`when the payload is the String ${rbInspect(claim)}`, () => {
          it(`raises when the ${claim} claim is verified against ${rbInspect(claim)}`, () => {
            expect(() => decode(claim, { [verifyClaim]: true, [claim]: claim })).toThrow(
              raisedWith(ClaimValidationError, /received <none>/),
            );
          });
        });
      }
    });

    describe("when a verified claim is missing", () => {
      const decode = (options: Record<string, unknown>) =>
        JWT.decode(JWT.encode({ data: "test" }, secret, "HS256"), secret, true, {
          algorithm: "HS256",
          ...options,
        });

      it("raises JWT::InvalidIssuerError when nil is one of the expected issuers", () => {
        expect(() => decode({ verifyIss: true, iss: [null] })).toThrow(
          new InvalidIssuerError("Invalid issuer. Expected [nil], received <none>"),
        );
      });

      it("raises JWT::InvalidIssuerError without calling an issuer Proc", () => {
        expect(() => decode({ verifyIss: true, iss: startsWithMe })).toThrow(
          raisedWith(InvalidIssuerError, /received <none>/),
        );
      });

      it("raises JWT::InvalidSubError when the expected subject is blank", () => {
        expect(() => decode({ verifySub: true, sub: "" })).toThrow(
          new InvalidSubError("Invalid subject. Expected , received <none>"),
        );
      });
    });

    describe("when the issuer is not a String", () => {
      const decode = (iss: unknown) =>
        JWT.decode(JWT.encode({ iss: 42 }, secret, "HS256"), secret, true, {
          algorithm: "HS256",
          verifyIss: true,
          iss,
        });

      it("decodes the token when the expected issuer is the same value", () => {
        expect(decode(42)[0]).toEqual({ iss: 42 });
      });

      it("raises JWT::InvalidIssuerError without calling an issuer Proc", () => {
        expect(() => decode(startsWithMe)).toThrow(raisedWith(InvalidIssuerError, /received 42$/));
      });
    });

    describe("when the audience is [nil]", () => {
      it("raises JWT::InvalidAudError when nil is one of the expected audiences", () => {
        const token = JWT.encode({ aud: [null] }, secret, "HS256");
        expect(() =>
          JWT.decode(token, secret, true, { algorithm: "HS256", verifyAud: true, aud: [null] }),
        ).toThrow(InvalidAudError);
      });
    });

    describe("claim verification order", () => {
      const token = () => JWT.encode({ nbf: Math.floor(Date.now() / 1000) + 100 }, "secret");

      describe("when two claims are invalid", () => {
        it("depends on the order of the parameters what error is raised", () => {
          expect(() =>
            JWT.decode(token(), "secret", true, { verifyJti: true, verifyNotBefore: true }),
          ).toThrow(new ImmatureSignature("Signature nbf has not been reached"));
        });
      });
    });
  });

  describe("when nil is passed as the token", () => {
    it("raises JWT::MalformedTokenError", () => {
      expect(() => JWT.decode(null, null, true)).toThrow(
        new MalformedTokenError("Nil JSON web token"),
      );
    });
  });

  describe("a token with no segments", () => {
    it("raises JWT::MalformedTokenError", () => {
      expect(() => JWT.decode("ThisIsNotAValidJWTToken", null, true)).toThrow(
        new MalformedTokenError("Not enough or too many segments"),
      );
    });
  });

  describe("a token with not enough segments", () => {
    it("raises JWT::MalformedTokenError", () => {
      const token = JWT.encode("ThisIsNotAValidJWTToken", "secret").split(".").slice(1, 3).join("");
      expect(() => JWT.decode(token, null, true)).toThrow(
        new MalformedTokenError("Not enough or too many segments"),
      );
    });
  });

  describe("a token with not too many segments", () => {
    it("raises JWT::MalformedTokenError", () => {
      expect(() =>
        JWT.decode("ThisIsNotAValidJWTToken.second.third.signature", null, true),
      ).toThrow(new MalformedTokenError("Not enough or too many segments"));
    });
  });

  describe("a token with invalid Base64 segments", () => {
    it("raises JWT::Base64DecodeError", () => {
      expect(() => JWT.decode("hello.there.world")).toThrow(
        new Base64DecodeError("Invalid base64 encoding"),
      );
    });
  });

  describe("a token with two segments but does not require verifying", () => {
    it('raises something else than "Not enough or too many segments"', () => {
      expect(() => JWT.decode("ThisIsNotAValidJWTToken.second", null, false)).toThrow(
        new Base64DecodeError("Invalid base64 encoding"),
      );
    });
  });

  it("should not verify token even if the payload has claims", () => {
    const head = "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9";
    const load = "eyJ1c2VyX2lkIjo1NCwiZXhwIjoxNTA0MzkwODA0fQ";
    const sign = "Skpi6FfYMbZ-DwW9ocyRIosNMdPMAIWRLYxRO68GTQk";

    expect(() => JWT.decode([head, load, sign].join("."), "", false)).not.toThrow();
  });

  it("should not raise InvalidPayload exception if payload is an array", () => {
    expect(() => JWT.encode(["my", "payload"], "secret")).not.toThrow();
  });

  it("should encode string payloads", () => {
    expect(() => JWT.encode("Hello World", "secret")).not.toThrow();
  });

  describe("when the alg value is given as a header parameter", () => {
    it("overrides the actual algorithm used", () => {
      const headers = JSON.parse(
        new TextDecoder().decode(
          Base64.urlDecode(
            JWT.encode("Hello World", "secret", "HS256", { alg: "HS123" }).split(".")[0],
          ),
        ),
      );
      expect(headers["alg"]).toBe("HS123");
    });

    it("should generate the same token", () => {
      expect(JWT.encode("Hello World", "secret", "HS256", { alg: "HS256" })).toBe(
        JWT.encode("Hello World", "secret", "HS256"),
      );
    });
  });

  describe("algorithm case insensitivity", () => {
    const payload = { a: 1, b: "b" };

    it("ignores algorithm casing during encode/decode", () => {
      let enc = JWT.encode(payload, "secret", "hs256");
      expect(JWT.decode(enc, "secret")).toEqual([payload, { alg: "HS256" }]);

      enc = JWT.encode(payload, rsaPrivate, "rs512");
      expect(JWT.decode(enc, rsaPublic, true, { algorithm: "RS512" })).toEqual([
        payload,
        { alg: "RS512" },
      ]);

      enc = JWT.encode(payload, rsaPrivate, "RS512");
      expect(JWT.decode(enc, rsaPublic, true, { algorithm: "rs512" })).toEqual([
        payload,
        { alg: "RS512" },
      ]);
    });

    it("raises error for invalid algorithm", () => {
      expect(() => JWT.encode(payload, "", "xyz")).toThrow(EncodeError);
    });
  });

  describe("::JWT.decode with verify_iat parameter", () => {
    const timeNow = Date.now();
    const token = () =>
      JWT.encode({ pay: "load", iat: Math.floor(timeNow / 1000) + 1 }, "secret", "HS256");

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(timeNow);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("leaves iat unverified by default", () => {
      expect(JWT.decode(token(), "secret", true)).toBeInstanceOf(Array);
    });

    it("verifies iat when the option is given", () => {
      expect(() => JWT.decode(token(), "secret", true, { verifyIat: true })).toThrow(
        new InvalidIatError("Invalid iat"),
      );
    });

    it("passes the leeway on to the iat verification", () => {
      expect(JWT.decode(token(), "secret", true, { verifyIat: { leeway: 1 } })).toBeInstanceOf(
        Array,
      );
    });
  });

  describe("::JWT.decode with x5c parameter", () => {
    const alg = "RS256";
    const rootCertificates = [new OpenSSL.X509.Certificate()];

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("calls X5cKeyFinder#from to verify the signature and return the payload", () => {
      vi.spyOn(
        X5cKeyFinder.prototype as unknown as Record<string, (...args: unknown[]) => unknown>,
        "buildStore",
      ).mockImplementation((...args: unknown[]) => {
        if (args[0] !== rootCertificates || args[1] !== null) throw new globalThis.Error("args");
        return null;
      });
      vi.spyOn(X5cKeyFinder.prototype, "from").mockReturnValue(rsaPublic);
      const encodedToken = JWT.encode(payload, rsaPrivate, alg);

      const [jwtPayload, header] = JWT.decode(encodedToken, null, true, {
        algorithm: alg,
        x5c: { rootCertificates },
      });

      expect(header["alg"]).toBe(alg);
      expect(jwtPayload).toEqual(payload);
    });
  });

  describe("when keyfinder given with 1 argument", () => {
    it("decodes the token", () => {
      const token = JWT.encode(payload, "HS256", "HS256");
      expect(
        JWT.decode(token, null, true, { algorithm: "HS256" }, (header) => header["alg"]),
      ).toContainEqual(payload);
    });
  });

  describe("when keyfinder given with 2 arguments", () => {
    it("decodes the token", () => {
      const token = JWT.encode(payload, payload["user_id"], "HS256");
      expect(
        JWT.decode(
          token,
          null,
          true,
          { algorithm: "HS256" },
          (_header, payload) => (payload as Payload)["user_id"],
        ),
      ).toContainEqual(payload);
    });
  });

  describe("when keyfinder given with 3 arguments", () => {
    it("decodes the token but does not pass the payload", () => {
      const token = JWT.encode(payload, "HS256", "HS256");
      const keyfinder = (header: Payload, tokenPayload?: unknown, nothing?: unknown) => {
        expect(tokenPayload).toBe(undefined);
        expect(nothing).toBe(undefined);
        return header["alg"];
      };
      expect(JWT.decode(token, null, true, { algorithm: "HS256" }, keyfinder)).toContainEqual(
        payload,
      );
    });
  });

  describe("when none token is and decoding without key and with verification", () => {
    it("decodes the token", () => {
      const noneToken = JWT.encode(payload, null, "none");
      expect(JWT.decode(noneToken, null, true, { algorithms: "none" })).toEqual([
        payload,
        { alg: "none" },
      ]);
    });
  });

  describe("when none token is decoded with a key given", () => {
    it("decodes the token", () => {
      const noneToken = JWT.encode(payload, null, "none");
      expect(JWT.decode(noneToken, "key", true, { algorithms: "none" })).toEqual([
        payload,
        { alg: "none" },
      ]);
    });
  });

  describe("when none token is decoded without verify", () => {
    it("decodes the token", () => {
      const noneToken = JWT.encode(payload, null, "none");
      expect(JWT.decode(noneToken, "key", false)).toEqual([payload, { alg: "none" }]);
    });
  });

  describe("when token ends with a newline char", () => {
    it("raises an error", () => {
      const token = `${JWT.encode(payload, "secret", "HS256")}\n`;
      expect(() => JWT.decode(token, "secret", true, { algorithm: "HS256" })).toThrow(
        new Base64DecodeError("Invalid base64 encoding"),
      );
    });
  });

  describe("when token ends with a newline char and strict_decoding enabled", () => {
    beforeEach(() => {
      JWT.configuration().strictBase64Decoding = true;
    });
    afterEach(() => {
      JWT.configuration().strictBase64Decoding = false;
    });

    it("raises JWT::Base64DecodeError", () => {
      const token = `${JWT.encode(payload, "secret", "HS256")}\n`;
      expect(() => JWT.decode(token, "secret", true, { algorithm: "HS256" })).toThrow(
        new Base64DecodeError("Invalid base64 encoding"),
      );
    });
  });

  describe("when multiple algorithms given", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("starts trying with the algorithm referred in the header", () => {
      const token = JWT.encode(payload, "secret", "HS256");
      const rsa = JWA.resolve("RS512");
      const verify = vi.spyOn(rsa, "verify");
      JWT.decode(token, "secret", true, { algorithm: ["RS512", "HS256"] });
      expect(verify).not.toHaveBeenCalled();
    });
  });

  describe("when keyfinder resolves to multiple keys and multiple algorithms given", () => {
    type EC = InstanceType<typeof OpenSSL.PKey.EC>;
    const ecPrivate = testPkey<EC>("ec256-private.pem");
    const ecPrivateV2 = testPkey<EC>("ec256-private-v2.pem");
    const hmacKey = "a-shared-hmac-key";

    const issKeyMappings: Record<string, unknown> = {
      ES256: [testPkey("ec256-public-v2.pem"), testPkey("ec256-public.pem")],
      HS256: hmacKey,
    };

    const keyfinder = (header: Payload, _: unknown) => issKeyMappings[header["iss"] as string];

    describe("with issue with ES256 keys", () => {
      it("tries until the first match", () => {
        const token = JWT.encode(payload, ecPrivate, "ES256", { iss: "ES256" });
        const result = JWT.decode(token, null, true, { algorithm: ["ES256", "HS256"] }, keyfinder);

        expect(result).toContainEqual(payload);
      });

      it("tries until the first match", () => {
        const token = JWT.encode(payload, ecPrivateV2, "ES256", { iss: "ES256" });
        const result = JWT.decode(token, null, true, { algorithm: ["ES256", "HS256"] }, keyfinder);

        expect(result).toContainEqual(payload);
      });
    });

    describe("with issue with HS256 keys", () => {
      it("tries until the first match", () => {
        const token = JWT.encode(payload, hmacKey, "HS256", { iss: "HS256" });
        const result = JWT.decode(token, null, true, { algorithm: ["ES256", "HS256"] }, keyfinder);

        expect(result).toContainEqual(payload);
      });
    });
  });

  describe("when token is missing the alg header", () => {
    it("raises JWT::IncorrectAlgorithm error", () => {
      const token =
        "e30.eyJ1c2VyX2lkIjoic29tZUB1c2VyLnRsZCJ9.DIKUOt1lwwzWSPBf508IYqk0KzC2PL97OZc6pECzE1I";
      expect(() => JWT.decode(token, "secret", true, { algorithm: "HS256" })).toThrow(
        new IncorrectAlgorithm("Token is missing alg header"),
      );
    });
  });

  describe("when token has null as the alg header", () => {
    it("raises JWT::IncorrectAlgorithm error", () => {
      const token =
        "eyJhbGciOm51bGx9.eyJwYXkiOiJsb2FkIn0.pizVPWJMK-GUuXXEcQD_faZGnZqz_6wKZpoGO4RdqbY";
      expect(() => JWT.decode(token, "secret", true, { algorithm: "HS256" })).toThrow(
        new IncorrectAlgorithm("Token is missing alg header"),
      );
    });
  });

  describe("when the alg is invalid", () => {
    it("raises JWT::IncorrectAlgorithm error", () => {
      const token =
        "eyJhbGciOiJIUzI1NiJ9.eyJwYXkiOiJsb2FkIn0.ZpAhTTtuo-CmbgT6-95NaM_wFckKeyI157baZ29H41o";
      expect(() => JWT.decode(token, "secret", true, { algorithm: "invalid-HS256" })).toThrow(
        new IncorrectAlgorithm("Expected a different algorithm"),
      );
    });
  });
});
