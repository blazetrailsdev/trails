import type {} from "@blazetrails/vitest-matchers";
import { hasKey, hashAref, hashDelete, keys } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientOptions, Params } from "../lib/client.js";
import { Headers } from "../lib/connection.js";
import { OAuth2 } from "../lib/oauth2.js";
import { capture } from "./support/capture.js";
import { authHeader, testAdapter } from "./support/test-adapter.js";

const { AccessToken } = OAuth2;
type AccessToken = InstanceType<typeof OAuth2.AccessToken>;
type Client = InstanceType<typeof OAuth2.Client>;
type Setting = "silenceExtraTokensWarning" | "silenceNoTokensWarning";

const VERBS = ["get", "post", "put", "patch", "delete"] as const;
const now = () => Math.floor(Date.now() / 1000);

const withSetting = (setting: Setting, value: boolean): void => {
  let original: unknown;

  beforeEach(() => {
    original = OAuth2.config()[setting];
    (OAuth2.config() as Params)[setting] = value;
  });

  afterEach(() => {
    (OAuth2.config() as Params)[setting] = original;
  });
};

const buildClient = ({
  options = {},
  token = "monkey",
  refreshBody = JSON.generate({
    access_token: "refreshed_foo",
    expires_in: 600,
    refresh_token: "refresh_bar",
  }),
}: {
  options?: Partial<ClientOptions>;
  token?: string | null;
  refreshBody?: string;
} = {}): Client =>
  new OAuth2.Client("abc", "def", { ...options, site: "https://api.example.com" }, (builder) => {
    builder.request("urlEncoded");
    builder.adapter(
      testAdapter((stub) => {
        for (const verb of VERBS) {
          stub.add(verb, "/token/header", (env) => [200, {}, authHeader(env.requestHeaders)]);
          stub.add(verb, `/token/query?access_token=${token ?? ""}`, (env) => [
            200,
            {},
            env.params["access_token"],
          ]);
          stub.add(verb, "/token/query_string", (env) => [
            200,
            {},
            decodeURIComponent(env.url.query!),
          ]);
          stub.add(verb, "/token/body", (env) => [200, {}, env.body]);
        }
        stub.post("/oauth/token", () => [200, { "Content-Type": "application/json" }, refreshBody]);
        stub.post("/oauth/revoke", (env) => [
          200,
          { "Content-type": "application/json" },
          env.body,
        ]);
      }),
    );
  });

const rescue = (block: () => unknown): Error => {
  try {
    block();
  } catch (e) {
    return e as Error;
  }
  throw new Error("expected an error to be raised");
};

describe("OAuth2::AccessToken", () => {
  const token = "monkey";
  let client: Client;

  beforeEach(() => {
    client = buildClient();
  });

  describe(".from_hash", () => {
    const hash = (): Params => ({
      access_token: token,
      id_token: "confusing bug here",
      refreshToken: "foobar",
      expiresAt: now() + 200,
      foo: "bar",
      headerFormat: "Bearer %",
      mode: "header",
      paramName: "access_token",
    });
    const symbolHash = (): Params => {
      const { access_token, id_token, ...rest } = hash();
      return { ":access_token": access_token, ":id_token": id_token, ...rest };
    };
    const extraTokensMessage =
      "OAuth2::AccessToken.from_hash: `hash` contained more than one 'token' key ([:access_token, :id_token]); using :access_token.\n";
    const printed = (hash: Params) => capture("stderr", () => AccessToken.fromHash(client, hash));

    it("return a hash equals to the hash used to initialize access token", () => {
      const hsh = hash();
      expect(AccessToken.fromHash(client, hsh).toHash()).toEqual(hsh);
    });

    describe("with warning for too many tokens", () => {
      withSetting("silenceExtraTokensWarning", false);

      it("warns on STDERR", async () => {
        expect(await printed(symbolHash())).toBe(extraTokensMessage);
      });

      describe("when one token", () => {
        withSetting("silenceExtraTokensWarning", false);

        it("does not warn on STDERR", async () => {
          expect(await printed({ access_token: token })).toBe("");
        });
      });

      describe("when silenced", () => {
        withSetting("silenceExtraTokensWarning", true);

        it("does not warn on STDERR", async () => {
          expect(await printed(symbolHash())).toBe("");
        });
      });
    });

    describe("with keys in a different order to the lookup", () => {
      withSetting("silenceExtraTokensWarning", false);

      it("warns on STDERR and selects the correct key", async () => {
        expect(await printed({ ":id_token": "confusing bug here", ":access_token": token })).toBe(
          extraTokensMessage,
        );
      });
    });

    describe("with warning for no token keys", () => {
      withSetting("silenceNoTokensWarning", false);
      const hash = { blather: "confusing bug here", rather: token };

      it("raises an error", () => {
        client = buildClient({ options: { raiseErrors: true } });
        expect(() => AccessToken.fromHash(client, hash)).toThrow(OAuth2.Error);
      });

      describe("when not raising errors", () => {
        beforeEach(() => {
          client = buildClient({ options: { raiseErrors: false } });
        });

        it("warns on STDERR", async () => {
          expect(await printed(hash)).toBe("OAuth2::AccessToken has no token\n");
        });

        const customHash = (name: string): Params => ({
          [name]: token,
          expiresAt: now() + 200,
          foo: "bar",
          headerFormat: "Bearer %",
          mode: "header",
          paramName: "lollipop",
          tokenName: "lollipop",
        });

        describe("when custom token_name valid", () => {
          it("finds token", () => {
            expect(AccessToken.fromHash(client, customHash("lollipop")).token).toBe("monkey");
          });

          it("does not warn when token is found", async () => {
            expect(await printed(customHash("lollipop"))).toBe("");
          });
        });

        describe("when custom token_name invalid", () => {
          describe("when silence_no_tokens_warning is false", () => {
            withSetting("silenceNoTokensWarning", false);

            it("finds no token", async () => {
              await capture("stderr", () => {
                expect(AccessToken.fromHash(client, customHash("babyshark")).token).toBe("");
              });
            });

            it("warns when no token is found", async () => {
              expect((await printed(customHash("babyshark"))).split(/(?<=\n)/)).toEqual([
                "\n",
                "OAuth2::AccessToken#from_hash key mismatch.\n",
                'Custom token_name (lollipop) is not found in (["babyshark", "expiresAt", "foo", "headerFormat", "mode", "paramName", "tokenName"])\n',
                "You may need to set `snaky: false`. See inline documentation for more info.\n",
                "        \n",
                "OAuth2::AccessToken has no token\n",
              ]);
            });
          });

          describe("when silence_no_tokens_warning is true", () => {
            withSetting("silenceNoTokensWarning", true);

            it("finds no token", () => {
              expect(AccessToken.fromHash(client, customHash("babyshark")).token).toBe("");
            });

            it("does not warn when no token is found", async () => {
              expect(await printed(customHash("babyshark"))).toBeEmpty();
            });
          });
        });
      });
    });
  });

  describe("#initialize", () => {
    it("assigns client and token", () => {
      const subject = new AccessToken(client, token, {});
      expect(subject.client).toBe(client);
      expect(subject.token).toBe(token);
    });

    it("assigns extra params", () => {
      const target = new AccessToken(client, token, { foo: "bar" });
      expect(target.params).toHaveKey("foo");
      expect(target.params["foo"]).toBe("bar");
    });

    const assertInitializedToken = (target: AccessToken): void => {
      expect(target.token).toBe(token);
      expect(target.isExpires()).toBe(true);
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which keys dispatches
      expect(keys(target.params)).toContain("foo");
      expect(hashAref(target.params, "foo")).toBe("bar");
    };

    it("initializes with a Hash", () => {
      const hash = { access_token: token, expiresAt: now() + 200, foo: "bar" };
      const target = AccessToken.fromHash(client, hash);
      assertInitializedToken(target);
    });

    it("from_hash does not modify opts hash", () => {
      const hash = { access_token: token, expiresAt: now() };
      const hashBefore = { ...hash };
      AccessToken.fromHash(client, hash);
      expect(hash).toEqual(hashBefore);
    });

    it("initializes with a form-urlencoded key/value string", () => {
      const kvform = `access_token=${token}&expires_at=${now() + 200}&foo=bar`;
      const target = AccessToken.fromKvform(client, kvform);
      assertInitializedToken(target);
    });

    describe("with options", () => {
      const build = (options: Params, value: string | null = token) =>
        new AccessToken(client, value, options);

      describe("with body mode", () => {
        it("sets options", () => {
          const target = build({ paramName: "foo", headerFormat: "Bearer %", mode: "body" });
          expect(target.options.paramName).toBe("foo");
          expect(target.options.headerFormat).toBe("Bearer %");
          expect(target.options.mode).toBe("body");
        });
      });

      describe("with header mode", () => {
        it("sets options", () => {
          const target = build({ headers: {}, mode: "header" });
          expect(target.options.headers).toBeNil();
          expect(target.options.mode).toBe("header");
        });
      });

      describe("with query mode", () => {
        it("sets options", () => {
          const target = build({ params: {}, paramName: "foo", mode: "query" });
          expect(target.options.paramName).toBe("foo");
          expect(target.options.params).toBeNil();
          expect(target.options.mode).toBe("query");
        });
      });

      describe("with invalid mode", () => {
        const mode = "this_is_bad";

        it("does not raise on initialize", () => {
          expect(() => build({ mode })).not.toThrow();
        });

        describe("with request", () => {
          it("raises", async () => {
            await expect(build({ mode }).post("/token/header")).rejects.toThrow(
              `invalid :mode option of ${mode}`,
            );
          });
        });

        describe("with client.options[:raise_errors] = true", () => {
          const options = { mode, raiseErrors: true };

          beforeEach(() => {
            client = buildClient({ options });
            expect(client.options.raiseErrors).toBe(true);
          });

          describe("when there is a token", () => {
            it("does not raise on initialize", () => {
              expect(() => build(options)).not.toThrow();
            });

            describe("with request", () => {
              it("raises", async () => {
                await expect(build(options).post("/token/header")).rejects.toThrow(
                  `invalid :mode option of ${mode}`,
                );
              });
            });
          });

          const itRaisesOnInitialize = (value: string | null) =>
            it("raises on initialize", () => {
              const error = rescue(() => build(options, value));
              expect(error).toBeInstanceOf(OAuth2.Error);
              expect(error.message).toBe(
                rbObjAsString({
                  ":error": "OAuth2::AccessToken has no token",
                  ":error_description": `Options are: ${rbObjAsString(options)}`,
                }),
              );
            });

          describe("when there is empty token", () => {
            itRaisesOnInitialize("");
          });

          describe("when there is nil token", () => {
            itRaisesOnInitialize(null);
          });
        });
      });

      describe("with verb-dependent mode", () => {
        const mode = (verb: string): string =>
          ({ get: "query", post: "header", delete: "header", put: "body", patch: "body" })[verb]!;

        for (const verb of VERBS) {
          it(`correctly handles a ${verb.toUpperCase()}`, async () => {
            const subject = build({ mode });
            expect((await subject[verb](`/token/${mode(verb)}`)).body()).toContain(token);
          });
        }

        describe("when invalid", () => {
          it("correctly handles an invalid mode by raising an error", async () => {
            await expect(build({ mode: () => "foobar" }).get("/token/foobar")).rejects.toThrow(
              "invalid :mode option of foobar",
            );
          });
        });
      });

      describe("with verb-dependent Hash mode", () => {
        const modeHash: Record<string, string> = {
          get: "query",
          post: "header",
          delete: "header",
          put: "body",
          patch: "body",
        };

        for (const verb of VERBS) {
          it(`correctly handles a ${verb.toUpperCase()} via Hash`, async () => {
            const expected = modeHash[verb] ?? "header";
            const subject = build({ mode: modeHash });
            expect((await subject[verb](`/token/${expected}`)).body()).toContain(token);
          });
        }

        describe("with fallback to :header for missing key", () => {
          it("defaults POST to header when not specified", async () => {
            const subject = build({ mode: { get: "query" } });
            expect((await subject.post("/token/header")).body()).toContain(token);
          });
        });

        describe("when invalid value", () => {
          it("raises an error for invalid mapping", async () => {
            await expect(build({ mode: { get: "foobar" } }).get("/token/foobar")).rejects.toThrow(
              "invalid :mode option of foobar",
            );
          });
        });
      });

      const itDoesNotRaise = (options: Params, value: string | null) =>
        it("does not raise on initialize", () => {
          expect(() => build(options, value)).not.toThrow();
        });
      const itHasToken = (options: Params, value: string | null) =>
        it(value ? "has token" : "has no token", () => {
          expect(build(options, value).token).toBe(value ?? "");
        });
      const itHasRefreshToken = (options: Params, value: string | null) =>
        it(options.refreshToken ? "has refresh_token" : "has no refresh_token", () => {
          expect(build(options, value).refreshToken ?? null).toBe(options.refreshToken ?? null);
        });

      describe("with client.options[:raise_errors] = false", () => {
        const options = { raiseErrors: false };
        const warnsOnStderr = (value: string | null) =>
          it("warns on STDERR", async () => {
            const printed = await capture("stderr", () => build(options, value));
            expect(printed).toBe("OAuth2::AccessToken has no token\n");
          });

        beforeEach(() => {
          client = buildClient({ options });
          expect(client.options.raiseErrors).toBe(false);
        });

        describe("when there is a token", () => {
          itDoesNotRaise(options, "hurdygurdy");
          itHasToken(options, "hurdygurdy");
          itHasRefreshToken(options, "hurdygurdy");

          describe("when there is refresh_token", () => {
            const options = { raiseErrors: false, refreshToken: "zxcv" };
            itDoesNotRaise(options, "hurdygurdy");
            itHasToken(options, "hurdygurdy");
            itHasRefreshToken(options, "hurdygurdy");
          });
        });

        describe("when there is empty token", () => {
          describe("when there is no refresh_token", () => {
            itDoesNotRaise(options, "");
            itHasToken(options, "");
            itHasRefreshToken(options, "");

            describe("with warning for no token", () => {
              withSetting("silenceNoTokensWarning", false);
              warnsOnStderr("");
            });
          });

          describe("when there is refresh_token", () => {
            const options = { raiseErrors: false, refreshToken: "qwer" };
            itDoesNotRaise(options, "");
            itHasToken(options, "");
            itHasRefreshToken(options, "");
          });
        });

        describe("when there is nil token", () => {
          withSetting("silenceNoTokensWarning", false);

          describe("when there is no refresh_token", () => {
            itDoesNotRaise(options, null);
            itHasToken(options, null);
            itHasRefreshToken(options, null);

            describe("with warning for no token", () => {
              warnsOnStderr(null);
            });
          });

          describe("when there is refresh_token", () => {
            const options = { raiseErrors: false, refreshToken: "asdf" };
            itDoesNotRaise(options, null);
            itHasToken(options, null);
            itHasRefreshToken(options, null);
          });
        });
      });

      describe("with client.options[:raise_errors] = true", () => {
        const options = { raiseErrors: true };
        const itRaisesOnInitialize = (value: string | null) =>
          it("raises on initialize", () => {
            const error = rescue(() => build(options, value));
            expect(error).toBeInstanceOf(OAuth2.Error);
            expect(error.message).toBe(
              rbObjAsString({
                ":error": "OAuth2::AccessToken has no token",
                ":error_description": `Options are: ${rbObjAsString(options)}`,
              }),
            );
          });

        beforeEach(() => {
          client = buildClient({ options });
          expect(client.options.raiseErrors).toBe(true);
        });

        describe("when there is a token", () => {
          itDoesNotRaise(options, "hurdygurdy");
          itHasToken(options, "hurdygurdy");
          itHasRefreshToken(options, "hurdygurdy");

          describe("when there is refresh_token", () => {
            const options = { raiseErrors: true, refreshToken: "zxcv" };
            itDoesNotRaise(options, "hurdygurdy");
            itHasToken(options, "hurdygurdy");
            itHasRefreshToken(options, "hurdygurdy");
          });
        });

        describe("when there is empty token", () => {
          describe("when there is no refresh_token", () => {
            itRaisesOnInitialize("");

            describe("when options contain sensitive parameters", () => {
              let options: Params;

              beforeEach(() => {
                options = {
                  raiseErrors: true,
                  id_token: "jwt.secret.payload",
                  client_secret: "topsecret",
                };
              });

              it("redacts sensitive parameter values in error description", () => {
                const err = rescue(() => build(options, ""));
                expect(err).toBeInstanceOf(OAuth2.Error);
                expect(err.message).toContain("id_token");
                expect(err.message).toContain("[FILTERED]");
                expect(err.message).not.toContain("jwt.secret.payload");
                expect(err.message).not.toContain("topsecret");
              });

              it("redacts sensitive keys nested inside hashes and arrays", () => {
                Object.assign(options, {
                  nested: [
                    {
                      password: "nested-password",
                      client_assertion: "nested-assertion",
                      public: "visible",
                    },
                  ],
                  accessToken: "camel-case-token",
                  opaque: "device_code=opaque-secret&state=visible-state",
                });

                const err = rescue(() => build(options, ""));
                expect(err).toBeInstanceOf(OAuth2.Error);
                for (const secret of [
                  "jwt.secret.payload",
                  "topsecret",
                  "nested-password",
                  "nested-assertion",
                  "camel-case-token",
                  "opaque-secret",
                ]) {
                  expect(err.message).not.toContain(secret);
                }
                expect(err.message).toInclude("public", "visible", "visible-state", "[FILTERED]");
              });

              it("uses configured filtered keys and label", () => {
                const originalLabel: unknown = OAuth2.config().get("filteredLabel");
                const originalKeys: unknown = OAuth2.config().get("filteredDebugKeys");
                try {
                  OAuth2.config().set("filteredLabel", "[REDACTED]");
                  OAuth2.config().set("filteredDebugKeys", ["tenant_credential"]);
                  options["tenant_credential"] = "custom-secret";

                  const err = rescue(() => build(options, ""));
                  expect(err).toBeInstanceOf(OAuth2.Error);
                  expect(err.message).toContain("[REDACTED]");
                  expect(err.message).not.toContain("custom-secret");
                } finally {
                  OAuth2.config().set("filteredLabel", originalLabel);
                  OAuth2.config().set("filteredDebugKeys", originalKeys);
                }
              });
            });
          });

          describe("when there is refresh_token", () => {
            const options = { raiseErrors: true, refreshToken: "qwer" };
            itDoesNotRaise(options, "");
            itHasToken(options, "");
            itHasRefreshToken(options, "");
          });
        });

        describe("when there is nil token", () => {
          describe("when there is no refresh_token", () => {
            itRaisesOnInitialize(null);
          });

          describe("when there is refresh_token", () => {
            const options = { raiseErrors: true, refreshToken: "asdf" };
            itDoesNotRaise(options, null);
            itHasToken(options, null);
            itHasRefreshToken(options, null);
          });
        });
      });
    });

    it("does not modify opts hash", () => {
      const opts = { paramName: "foo", headerFormat: "Bearer %", mode: "body" };
      const optsBefore = { ...opts };
      new AccessToken(client, token, opts);
      expect(opts).toEqual(optsBefore);
    });

    describe("expires_at", () => {
      const expiresAt = 1_361_396_829;
      const hash = { access_token: token, expiresAt: String(expiresAt), foo: "bar" };

      it("initializes with an integer timestamp expires_at", () => {
        const target = AccessToken.fromHash(client, { ...hash, expiresAt });
        assertInitializedToken(target);
        expect(target.expiresAt).toBe(expiresAt);
      });

      it("initializes with a string timestamp expires_at", () => {
        const target = AccessToken.fromHash(client, hash);
        assertInitializedToken(target);
        expect(target.expiresAt).toBe(expiresAt);
      });

      it("initializes with a string time expires_at", () => {
        const iso8601 = new Date(expiresAt * 1000).toISOString();
        const target = AccessToken.fromHash(client, { ...hash, expiresAt: iso8601 });
        assertInitializedToken(target);
        expect(target.expiresAt).toBe(expiresAt);
      });
    });

    describe("expires_latency", () => {
      const expiresAt = 1_530_000_000;
      const expiresIn = 100;
      const expiresLatency = 10;
      const hash: Params = { access_token: token, expiresLatency, expiresIn };

      afterEach(() => {
        vi.useRealTimers();
      });

      it("sets it via options", () => {
        const target = AccessToken.fromHash(client, {
          ...hash,
          expiresLatency: String(expiresLatency),
        });
        expect(target.expiresLatency).toBe(expiresLatency);
      });

      it("sets it nil by default", () => {
        const target = AccessToken.fromHash(client, { access_token: token, expiresIn });
        expect(target.expiresLatency).toBeNil();
      });

      it("reduces expires_at by the given amount", () => {
        vi.useFakeTimers({ now: expiresAt * 1000, toFake: ["Date"] });
        const target = AccessToken.fromHash(client, hash);
        expect(target.expiresAt).toBe(expiresAt + expiresIn - expiresLatency);
      });

      it("reduces expires_at by the given amount if expires_at is provided as option", () => {
        const target = AccessToken.fromHash(client, { ...hash, expiresAt });
        expect(target.expiresAt).toBe(expiresAt - expiresLatency);
      });

      describe("when neither expires_in nor expires_at is provided", () => {
        const hash = { access_token: token, expiresLatency };

        it("does not raise", () => {
          expect(() => AccessToken.fromHash(client, hash)).not.toThrow();
        });

        it("does not expire", () => {
          const target = AccessToken.fromHash(client, hash);
          expect(target.expiresAt).toBeNil();
          expect(target.isExpires()).toBe(false);
          expect(target.isExpired()).toBe(false);
        });

        it("retains expires_latency", () => {
          const target = AccessToken.fromHash(client, hash);
          expect(target.expiresLatency).toBe(expiresLatency);
        });
      });

      describe("when expires_in is zero", () => {
        const zero = { ...hash, expiresIn: 0 };

        it("does not raise", () => {
          expect(() => AccessToken.fromHash(client, zero)).not.toThrow();
        });

        it("does not expire", () => {
          const target = AccessToken.fromHash(client, zero);
          expect(target.expiresAt).toBeNil();
          expect(target.isExpires()).toBe(false);
        });
      });

      describe("when the token endpoint response omits expires_in", () => {
        it("builds a non-expiring token via Client#get_token", async () => {
          client = buildClient({
            refreshBody: JSON.generate({
              access_token: "refreshed_foo",
              refresh_token: "refresh_bar",
            }),
          });
          const target = (await client.getToken(
            { grant_type: "refresh_token", refresh_token: "abaca" },
            { expiresLatency },
          ))!;
          expect(target.token).toBe("refreshed_foo");
          expect(target.expiresLatency).toBe(expiresLatency);
          expect(target.isExpires()).toBe(false);
        });
      });
    });
  });

  describe("#request", () => {
    let subject: AccessToken;

    beforeEach(() => {
      subject = new AccessToken(client, token, {});
    });

    describe("with :mode => :header", () => {
      beforeEach(() => {
        subject.options.mode = "header";
      });

      for (const verb of VERBS) {
        it(`sends the token in the Authorization header for a ${verb.toUpperCase()} request`, async () => {
          expect((await subject.post("/token/header")).body()).toContain(token);
        });
      }
    });

    describe("with :mode => :query", () => {
      beforeEach(() => {
        subject.options.mode = "query";
      });

      for (const verb of VERBS) {
        it(`sends the token in the body for a ${verb.toUpperCase()} request`, async () => {
          expect((await subject.post("/token/query")).body()).toBe(token);
        });

        it(`sends a ${verb.toUpperCase()} request and options[:param_name] include [number].`, async () => {
          subject.options.paramName = "auth[1]";
          expect((await subject[verb]("/token/query_string")).body()).toContain(`auth[1]=${token}`);
        });
      }
    });

    describe("with :mode => :body", () => {
      beforeEach(() => {
        subject.options.mode = "body";
      });

      for (const verb of VERBS) {
        it(`sends the token in the body for a ${verb.toUpperCase()} request`, async () => {
          const body = (await subject.post("/token/body")).body() as string;
          expect(body.split("=").at(-1)).toBe(token);
        });

        describe("when options[:param_name] include [number]", () => {
          it(`sends a ${verb.toUpperCase()} request when body is a hash`, async () => {
            subject.options.paramName = "auth[1]";
            const response = await subject[verb]("/token/body", { body: { hi: "there" } });
            expect(response.body()).toContain(`auth%5B1%5D=${token}`);
          });

          it(`sends a ${verb.toUpperCase()} request when body is overridden as string`, async () => {
            subject.options.paramName = "snoo[1]";
            const response = await subject[verb]("/token/body", { body: "hi_there" });
            expect(response.body()).toContain(`hi_there&snoo[1]=${token}`);
          });
        });
      }
    });

    describe("with params including [number]", () => {
      for (const verb of VERBS) {
        it(`sends ${verb.toUpperCase()} correct query`, async () => {
          const response = await subject[verb]("/token/query_string", {
            params: { "foo[bar][1]": "val" },
          });
          expect(response.body()).toContain("foo[bar][1]=val");
        });
      }
    });
  });

  describe("#expires?", () => {
    it("is false if there is no expires_at", () => {
      expect(new AccessToken(client, token).isExpires()).toBe(false);
    });

    it("is true if there is an expires_in", () => {
      const access = new AccessToken(client, token, { refreshToken: "abaca", expiresIn: 600 });
      expect(access.isExpires()).toBe(true);
    });

    it("is true if there is an expires_at", () => {
      const access = new AccessToken(client, token, {
        refreshToken: "abaca",
        expiresIn: now() + 600,
      });
      expect(access.isExpires()).toBe(true);
    });
  });

  describe("#expired?", () => {
    const build = (options: Params = {}) => new AccessToken(client, token, options);

    afterEach(() => {
      vi.useRealTimers();
    });

    it("is false if there is no expires_in or expires_at", () => {
      expect(build().isExpired()).toBe(false);
    });

    it("is false if expires_in is 0 (token is permanent)", () => {
      expect(build({ refreshToken: "abaca", expiresIn: 0 }).isExpired()).toBe(false);
    });

    it("is false if expires_in is in the future", () => {
      expect(build({ refreshToken: "abaca", expiresIn: 10_800 }).isExpired()).toBe(false);
    });

    it("is true if expires_at is in the past", () => {
      const access = build({ refreshToken: "abaca", expiresIn: 600 });
      vi.useFakeTimers({ now: Date.now() + 10_800_000, toFake: ["Date"] });
      expect(access.isExpired()).toBe(true);
    });

    it("is true if expires_at is now", () => {
      vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
      const access = build({ refreshToken: "abaca", expiresAt: now() });
      expect(access.isExpired()).toBe(true);
    });
  });

  describe("#refresh", () => {
    class NewAccessToken extends AccessToken {
      static override fromHash(client: Client, hash: Params): NewAccessToken {
        return new this(client, hashDelete(hash, "access_token"), hash);
      }

      static containsToken(hash: Params): boolean {
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which hasKey dispatches
        return hasKey(hash, "refresh_token");
      }
    }
    const options = { accessTokenClass: NewAccessToken };
    const buildAccess = (refreshToken: string | null = "abaca") =>
      new AccessToken(client, token, {
        refreshToken,
        expiresIn: 600,
        paramName: "o_param",
        accessTokenClass: NewAccessToken,
      });
    let access: AccessToken;
    let newAccess: NewAccessToken;
    const setup = (refreshBody?: string): void => {
      client = buildClient({ options, refreshBody });
      access = buildAccess();
      newAccess = new NewAccessToken(client, token, { refreshToken: "abaca" });
    };

    beforeEach(() => setup());

    describe("without refresh_token", () => {
      it("raises when no refresh_token", async () => {
        const error = await buildAccess(null)
          .refresh()
          .catch((e) => e);
        expect(error).toBeInstanceOf(OAuth2.Error);
        expect(error.message).toBe(rbObjAsString({ ":error": "A refresh_token is not available" }));
      });
    });

    it("returns a refresh token with appropriate values carried over", async () => {
      const refreshed = await access.refresh();
      expect(access.client).toBe(refreshed.client);
      expect(access.options.paramName).toBe(refreshed.options.paramName);
    });

    it("returns a refresh token of the same access token class", async () => {
      const refreshed = await newAccess.refreshBang();
      expect(newAccess.constructor).toBe(refreshed.constructor);
    });

    describe("with a nil refresh_token in the response", () => {
      it("copies the refresh_token from the original token", async () => {
        setup(
          JSON.generate({ access_token: "refreshed_foo", expires_in: 600, refresh_token: null }),
        );
        const refreshed = await access.refresh();

        expect(refreshed.refreshToken).toBe(access.refreshToken);
      });
    });

    describe("with a not-nil refresh_token in the response", () => {
      it("copies the refresh_token from the original token", async () => {
        setup(
          JSON.generate({
            access_token: "refreshed_foo",
            expires_in: 600,
            refresh_token: "qerwer",
          }),
        );
        const refreshed = await access.refresh();

        expect(refreshed.token).toBe("refreshed_foo");
        expect(refreshed.refreshToken).toBe("qerwer");
      });
    });

    describe("with a not-nil, not camel case, refresh_token in the response", () => {
      it("copies the refresh_token from the original token", async () => {
        setup(
          JSON.generate({ accessToken: "refreshed_foo", expires_in: 600, refreshToken: "qerwer" }),
        );
        const refreshed = await access.refresh();

        expect(refreshed.token).toBe("refreshed_foo");
        expect(refreshed.refreshToken).toBe("qerwer");
      });
    });

    describe("with a custom access_token_class", () => {
      it("returns a refresh token of NewAccessToken", async () => {
        const refreshed = await access.refreshBang();

        expect(newAccess.constructor).toBe(refreshed.constructor);
      });
    });
  });

  describe("#revoke", () => {
    const token = "monkey123";
    const refreshToken = "refreshmonkey123";
    let accessToken: AccessToken;

    beforeEach(() => {
      client = buildClient({ token });
      accessToken = new AccessToken(client, token, { refreshToken });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    const okResponse = () =>
      new OAuth2.Response({ status: 200, headers: new Headers(), body: null });

    describe("with no token_type_hint specified", () => {
      it("revokes the access token by default", async () => {
        expect((await accessToken.revoke()).status()).toBe(200);
      });
    });

    describe("with access_token token_type_hint", () => {
      it("revokes the access token", async () => {
        await expect(
          accessToken.revoke({ token_type_hint: "access_token" }),
        ).resolves.toBeInstanceOf(OAuth2.Response);
      });
    });

    describe("with refresh_token token_type_hint", () => {
      it("revokes the refresh token", async () => {
        await expect(
          accessToken.revoke({ token_type_hint: "refresh_token" }),
        ).resolves.toBeInstanceOf(OAuth2.Response);
      });
    });

    const itRaisesError = (params: Params, message: RegExp) =>
      it("raises an OAuth2::Error", async () => {
        const error = await accessToken.revoke(params).catch((e) => e);
        expect(error).toBeInstanceOf(OAuth2.Error);
        expect(error.message).toMatch(message);
      });

    describe("with invalid token_type_hint", () => {
      itRaisesError({ token_type_hint: "invalid_type" }, /token_type_hint must be one of/);
    });

    describe("when refresh_token is specified but not available", () => {
      beforeEach(() => {
        accessToken = new AccessToken(client, "abc", { refreshToken: null });
      });

      itRaisesError(
        { token_type_hint: "refresh_token" },
        /refresh_token is not available for revoking/,
      );
    });

    describe("when refresh_token is, but access_token is not, available", () => {
      it("revokes refresh_token", async () => {
        accessToken = new AccessToken(client, "abc", { refreshToken });
        const revokeToken = vi.spyOn(client, "revokeToken").mockResolvedValue(okResponse());
        (accessToken as { token: string | null }).token = null;

        await expect(accessToken.revoke()).resolves.toBeInstanceOf(OAuth2.Response);
        expect(revokeToken).toHaveBeenCalledWith(refreshToken, "refresh_token", {}, undefined);
      });
    });

    describe("when no tokens are available", () => {
      beforeEach(() => {
        accessToken = new AccessToken(client, "abc", { refreshToken: null });
        (accessToken as { token: string | null }).token = null;
      });

      itRaisesError({}, /unknown token type is not available for revoking/);
    });

    describe("with additional params", () => {
      it("passes them to the client", async () => {
        const revokeToken = vi.spyOn(client, "revokeToken").mockResolvedValue(okResponse());

        await expect(accessToken.revoke({ extra: "param" })).resolves.toBeInstanceOf(
          OAuth2.Response,
        );
        expect(revokeToken).toHaveBeenCalledWith(
          token,
          "access_token",
          { extra: "param" },
          undefined,
        );
      });
    });

    describe("with a block", () => {
      it("passes the block to the client", async () => {
        await expect(accessToken.revoke({}, () => undefined)).resolves.toBeInstanceOf(
          OAuth2.Response,
        );
      });

      it("has status 200", async () => {
        expect((await accessToken.revoke({}, () => undefined)).status()).toBe(200);
      });

      it("executes the block", async () => {
        let apple = 0;
        await accessToken.revoke({}, () => {
          apple += 1;
        });
        expect(apple).toBe(1);
      });
    });
  });

  describe("#to_hash", () => {
    it("return a hash equal to the hash used to initialize access token", () => {
      const hash = {
        access_token: token,
        refreshToken: "foobar",
        expiresAt: now() + 200,
        headerFormat: "Bearer %",
        mode: "header",
        paramName: "access_token",
        foo: "bar",
      };
      const accessToken = AccessToken.fromHash(client, rbObjDup(hash));
      expect(accessToken.toHash()).toEqual(hash);
    });

    describe("with token_name", () => {
      it("return a hash equal to the hash used to initialize access token", async () => {
        const hash = {
          access_token: "",
          refreshToken: "foobar",
          expiresAt: now() + 200,
          headerFormat: "Bearer %",
          mode: "header",
          paramName: "access_token",
          tokenName: "banana_face",
          foo: "bar",
        };
        await capture("stderr", () => {
          const accessToken = AccessToken.fromHash(client, rbObjDup(hash));
          expect(accessToken.toHash()).toEqual(hash);
        });
      });
    });
  });

  describe("#inspect", () => {
    const inspectResult = () =>
      new AccessToken(null as unknown as Client, "secret-token", {
        refreshToken: "secret-refresh-token",
      }).inspect();

    it("filters out the @token value", () => {
      expect(inspectResult()).toContain("@token=[FILTERED]");
    });

    it("filters out the @refresh_token value", () => {
      expect(inspectResult()).toContain("@refresh_token=[FILTERED]");
    });
  });
});
