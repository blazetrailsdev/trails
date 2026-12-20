import { Builder } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { Cookie } from "@blazetrails/rack-session";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { beforeEach, describe, expect, it } from "vitest";
import { AuthHash } from "../../lib/auth-hash.js";
import { Developer } from "../../lib/strategies/developer.js";
import { StrategyMacros, type StrategyMacrosHost } from "../../lib/test/strategy-macros.js";
import "../helper.js";

type Env = Record<string, unknown>;

describe("OmniAuth::Test::StrategyMacros", () => {
  const app = () =>
    new Builder(null, {}, (b) => {
      b.freezeApp();
      b.use(Cookie, { secret: SecureRandom.hex(32) });
      b.use(Developer);
      b.run((_env: Env) => Promise.resolve([200, {}, ["Not Found"]]) as never);
    }).toApp();

  function group(): StrategyMacrosHost & typeof StrategyMacros & { session: Session } {
    const session = new Session(app() as never);
    return { ...StrategyMacros, it, session, lastRequest: () => session.lastRequest() };
  }

  describe("after a successful callback", () => {
    const g = group();
    beforeEach(async () => {
      await g.session.post("/auth/developer/callback", {
        name: "Example User",
        email: "user@example.com",
      });
    });

    g.setsAnAuthHash();
    g.setsProviderTo("developer");
    g.setsUidTo("user@example.com");
    g.setsUserInfoTo(null);
  });

  describe("without an auth hash", () => {
    const g = group();
    beforeEach(async () => {
      await g.session.get("/");
    });

    g.setsProviderTo(null);
    g.setsUidTo(null);
    g.setsUserInfoTo(null);
  });

  function runMacro(env: Env, macro: keyof typeof StrategyMacros, ...args: unknown[]) {
    const examples: Array<[string, () => unknown]> = [];
    const request = { env };
    const g = {
      ...StrategyMacros,
      it: (description: string, block: () => unknown) => examples.push([description, block]),
      lastRequest: () => request,
    };
    Reflect.apply(g[macro], g, args);
    return examples.map(([description, block]) => [description, outcome(block)]);
  }

  function outcome(block: () => unknown): unknown {
    try {
      block();
      return ":passed";
    } catch (error) {
      return (error as object).constructor.name;
    }
  }

  const notMet = () => "AssertionError";

  const authEnv = (auth: unknown) => ({ "omniauth.auth": auth });

  describe("#sets_an_auth_hash", () => {
    it("defines an example that passes when the auth hash is a Hash", () => {
      expect(runMacro(authEnv({}), "setsAnAuthHash")).toEqual([["sets an auth hash", ":passed"]]);
    });

    it("defines an example that passes when the auth hash is a Hash subclass", () => {
      expect(runMacro(authEnv(new AuthHash()), "setsAnAuthHash")).toEqual([
        ["sets an auth hash", ":passed"],
      ]);
    });

    it("defines an example that fails when the auth hash is missing", () => {
      expect(runMacro({}, "setsAnAuthHash")).toEqual([["sets an auth hash", notMet()]]);
    });

    it("defines an example that fails when the auth hash is not a Hash", () => {
      expect(runMacro(authEnv([]), "setsAnAuthHash")).toEqual([["sets an auth hash", notMet()]]);
    });
  });

  const macros: Array<[keyof typeof StrategyMacros, string, string, string]> = [
    ["setsProviderTo", "sets_provider_to", "provider", "sets the provider to"],
    ["setsUidTo", "sets_uid_to", "uid", "sets the UID to"],
    ["setsUserInfoTo", "sets_user_info_to", "user_info", "sets the user_info to"],
  ];
  for (const [macro, rubyName, key, description] of macros) {
    describe(`#${rubyName}`, () => {
      it("defines an example that passes when the value matches", () => {
        const env = authEnv({ [key]: "expected" });
        expect(runMacro(env, macro, "expected")).toEqual([[`${description} expected`, ":passed"]]);
      });

      it("compares the value with ==", () => {
        expect(runMacro(authEnv({ [key]: 1.0 }), macro, 1)).toEqual([
          [`${description} 1`, ":passed"],
        ]);
      });

      it("defines an example that fails when the value differs", () => {
        const env = authEnv({ [key]: "other" });
        expect(runMacro(env, macro, "expected")).toEqual([[`${description} expected`, notMet()]]);
      });

      it("reads the value with a String key", () => {
        const env = authEnv({ [`:${key}`]: "expected" });
        expect(runMacro(env, macro, "expected")).toEqual([[`${description} expected`, notMet()]]);
      });

      it("treats a missing key as nil", () => {
        expect(runMacro(authEnv({}), macro, null)).toEqual([[`${description} `, ":passed"]]);
      });

      it("treats a missing auth hash as nil", () => {
        expect(runMacro({}, macro, null)).toEqual([[`${description} `, ":passed"]]);
      });

      it("defines an example that fails when the auth hash is missing and a value is expected", () => {
        expect(runMacro({}, macro, "expected")).toEqual([[`${description} expected`, notMet()]]);
      });
    });
  }
});
