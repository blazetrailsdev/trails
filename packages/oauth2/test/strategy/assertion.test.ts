import type {} from "@blazetrails/vitest-matchers";
import { JWT } from "@blazetrails/jwt";
import { Utils } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { beforeEach, describe, expect, it } from "vitest";
import type { Params } from "../../lib/client.js";
import { Connection } from "../../lib/connection.js";
import { OAuth2 } from "../../lib/oauth2.js";
import type { EncodingOptions } from "../../lib/strategy/assertion.js";
import { testAdapter } from "../support/test-adapter.js";
import { raising } from "../support/raising.js";

describe("OAuth2::Strategy::Assertion", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a parsed document, read by key
  let requestBody: Record<string, any> | null;
  let responseFormat: string;
  let client: InstanceType<typeof OAuth2.Client>;
  let clientAssertion: InstanceType<typeof OAuth2.Strategy.Assertion>;

  const buildClient = (authScheme: string): void => {
    client = new OAuth2.Client("abc", "def", { site: "http://api.example.com", authScheme });
    client.connection = new Connection(client.site, client.options.connectionOpts, (b) => {
      b.request("urlEncoded");
      b.adapter(
        testAdapter((stub) =>
          stub.post("/oauth/token", (tokenRequest) => {
            requestBody = Utils.parseNestedQuery(tokenRequest.body as string);

            switch (responseFormat) {
              case "formencoded":
                return [
                  200,
                  { "Content-Type": "application/x-www-form-urlencoded" },
                  "expires_in=600&access_token=salmon&refresh_token=trout",
                ];
              case "json":
                return [
                  200,
                  { "Content-Type": "application/json" },
                  '{"expires_in":600,"access_token":"salmon","refresh_token":"trout"}',
                ];
              default:
                throw new Error(
                  "Please define @response_format to choose a response content type!",
                );
            }
          }),
        ),
      );
    });
    clientAssertion = client.assertion();
  };

  beforeEach(() => {
    requestBody = null;
    buildClient("requestBody");
  });

  describe("#authorize_url", () => {
    it("raises NotImplementedError", () => {
      expect(() => clientAssertion.authorizeUrl()).toThrow(NotImplementedError);
    });
  });

  describe("#get_token", () => {
    const algorithm = "HS256";
    const key = "arowana";
    const timestamp = Math.floor(Date.now() / 1000);
    const claims: Params = {
      iss: "carp@example.com",
      scope: "https://oauth.example.com/auth/flounder",
      aud: "https://sturgeon.example.com/oauth2/token",
      exp: timestamp + 3600,
      iat: timestamp,
      sub: "12345",
      custom_claim: "ling cod",
    };

    beforeEach(() => {
      responseFormat = "json";
    });

    describe("assembling a JWT assertion", () => {
      const itBehavesLikeEncodesTheJWT = (encodingOpts: () => EncodingOptions): void => {
        const jwt = () => {
          const { key, algorithm } = encodingOpts();
          const [payload, header] = JWT.decode(requestBody!["assertion"], key, true, {
            algorithm: algorithm as string,
          }) as unknown as [Params, Params];
          return { payload, header };
        };

        beforeEach(async () => {
          await clientAssertion.getToken(claims, encodingOpts());
          if (requestBody == null) throw new Error("No request made!");
        });

        it("indicates algorithm in the header", () => {
          const { header } = jwt();
          expect(header).not.toBeNull();
          expect(header["alg"]).toBe(encodingOpts().algorithm);
        });

        it("has claims", () => {
          const { payload } = jwt();
          expect(payload).not.toBeNull();
          expect(Object.keys(payload)).toContainExactly(
            "iss",
            "scope",
            "aud",
            "exp",
            "iat",
            "sub",
            "custom_claim",
          );
          for (const [key, claim] of Object.entries(payload)) {
            expect(claims[key]).toEqual(claim);
          }
        });
      };

      describe("when encoding as HS256", () => {
        itBehavesLikeEncodesTheJWT(() => ({ algorithm: "HS256", key: "super_secret!" }));

        describe("with real key", () => {
          itBehavesLikeEncodesTheJWT(() => ({
            algorithm: "HS256",
            key: "1883be842495c3b58f68ca71fbf1397fbb9ed2fdf8990f8404a25d0a1b995943",
          }));
        });
      });

      describe("when encoding as RS256", () => {
        const key = new OpenSSL.PKey.RSA(2048);
        itBehavesLikeEncodesTheJWT(() => ({ algorithm: "RS256", key }));

        describe("with private key", () => {
          const privateKey = new OpenSSL.PKey.RSA(key.toPem());
          itBehavesLikeEncodesTheJWT(() => ({ algorithm: "RS256", key: privateKey }));
        });
      });

      describe("with bad encoding params", () => {
        describe("non-supported algorithms", () => {
          it("raises JWT::EncodeError", async () => {
            const encodingOpts = { algorithm: "the blockchain", key: "machine learning" };
            await expect(clientAssertion.getToken(claims, encodingOpts)).rejects.toThrow(
              raising(JWT.EncodeError, "Unsupported signing method"),
            );
          });
        });

        const itRaisesArgumentError = (encodingOpts: unknown) =>
          it("raises ArgumentError", async () => {
            await expect(
              clientAssertion.getToken(claims, encodingOpts as EncodingOptions),
            ).rejects.toThrow(raising(ArgumentError, /encoding_opts/));
          });

        describe("of a wrong object type", () => {
          itRaisesArgumentError("the cloud");
        });

        describe("missing encoding_opts[:algorithm]", () => {
          itRaisesArgumentError({ key });
        });

        describe("missing encoding_opts[:key]", () => {
          itRaisesArgumentError({ algorithm });
        });

        describe("when including a Key ID (kid)", () => {
          const kid = "my_super_secure_key_id_123";
          const key = "new_secret_key";

          itBehavesLikeEncodesTheJWT(() => ({ algorithm: "HS256", key, kid }));

          it("includes the kid in the JWT header", () => {
            const [, header] = JWT.decode(requestBody!["assertion"], key, true, {
              algorithm: "HS256",
            }) as unknown as [Params, Params];
            expect(header).not.toBeNull();
            expect(header["kid"]).toBe(kid);
          });
        });
      });
    });

    describe("POST request parameters", () => {
      const keys = () => Object.keys(requestBody!);

      describe("when using :auth_scheme => :request_body", () => {
        it("includes assertion and grant_type, along with the client parameters", async () => {
          await clientAssertion.getToken(claims, { algorithm, key });
          expect(requestBody).not.toBeNull();
          expect(keys()).toContainExactly("assertion", "client_id", "client_secret", "grant_type");
          expect(requestBody!["grant_type"]).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
          expect(requestBody!["assertion"]).toBeTypeOf("string");
          expect(requestBody!["client_id"]).toBe("abc");
          expect(requestBody!["client_secret"]).toBe("def");
        });

        it("includes other params via request_options", async () => {
          await clientAssertion.getToken(claims, { algorithm, key }, { scope: "dover sole" });
          expect(requestBody).not.toBeNull();
          expect(keys()).toContainExactly(
            "assertion",
            "client_id",
            "client_secret",
            "grant_type",
            "scope",
          );
          expect(requestBody!["grant_type"]).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
          expect(requestBody!["assertion"]).toBeTypeOf("string");
          expect(requestBody!["scope"]).toBe("dover sole");
          expect(requestBody!["client_id"]).toBe("abc");
          expect(requestBody!["client_secret"]).toBe("def");
        });
      });

      describe("when using :auth_scheme => :basic_auth", () => {
        beforeEach(() => buildClient("basicAuth"));

        it("includes assertion and grant_type by default", async () => {
          await clientAssertion.getToken(claims, { algorithm, key });
          expect(requestBody).not.toBeNull();
          expect(keys()).toContainExactly("assertion", "grant_type");
          expect(requestBody!["grant_type"]).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
          expect(requestBody!["assertion"]).toBeTypeOf("string");
        });

        it("includes other params via request_options", async () => {
          await clientAssertion.getToken(claims, { algorithm, key }, { scope: "dover sole" });
          expect(requestBody).not.toBeNull();
          expect(keys()).toContainExactly("assertion", "grant_type", "scope");
          expect(requestBody!["grant_type"]).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
          expect(requestBody!["assertion"]).toBeTypeOf("string");
          expect(requestBody!["scope"]).toBe("dover sole");
        });
      });
    });

    describe("returning the response", () => {
      const accessToken = async (responseOpts: Params = {}) =>
        (await clientAssertion.getToken(claims, { algorithm, key }, {}, responseOpts))!;

      for (const mode of ["json", "formencoded"]) {
        describe(`when the content type is ${mode}`, () => {
          beforeEach(() => {
            responseFormat = mode;
          });

          it("returns an AccessToken", async () => {
            expect(await accessToken()).toBeInstanceOf(OAuth2.AccessToken);
          });

          it("returns AccessToken with same Client", async () => {
            expect((await accessToken()).client).toBe(client);
          });

          it("returns AccessToken with #token", async () => {
            expect((await accessToken()).token).toBe("salmon");
          });

          it("returns AccessToken with #expires_in", async () => {
            expect((await accessToken()).expiresIn).toBe(600);
          });

          it("returns AccessToken with #expires_at", async () => {
            expect((await accessToken()).expiresAt).not.toBeNull();
          });

          it("sets AccessToken#refresh_token to nil", async () => {
            expect((await accessToken()).refreshToken).toBe("trout");
          });

          describe("with custom response_opts", () => {
            it("passes them into the token params", async () => {
              const responseOpts = { custom_token_option: "mackerel" };
              expect((await accessToken(responseOpts)).params).toEqualRuby(responseOpts);
            });
          });

          describe("when no custom opts are passed in", () => {
            it("does not set any params by default", async () => {
              expect((await accessToken({})).params).toEqualRuby({});
            });
          });
        });
      }
    });
  });
});
