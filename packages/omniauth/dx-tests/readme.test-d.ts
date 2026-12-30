import { OmniAuth, type Builder } from "@blazetrails/omniauth";
import { describe, expectTypeOf, it } from "vitest";

declare const builder: Builder;

describe("Builder", () => {
  it("adds a provider by name or class", () => {
    builder.provider("developer", { fields: ["name"] });
    builder.provider(OmniAuth.Strategies.Developer);
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1+)
    builder.provider();
  });
});

describe("OmniAuth", () => {
  it("is configured in a block, which it answers", () => {
    expectTypeOf(OmniAuth.configure((config) => config.pathPrefix)).toEqualTypeOf<string | null>();
    expectTypeOf(OmniAuth.mockAuthFor("github")).toEqualTypeOf<InstanceType<
      typeof OmniAuth.AuthHash
    > | null>();
  });
});

describe("Configuration", () => {
  it("types the env its phase blocks are given", () => {
    const config = OmniAuth.config();
    config.onFailure((env) => expectTypeOf(env).toEqualTypeOf<Record<string, unknown>>());
    config.beforeRequestPhase((env) => env["omniauth.strategy"]);
    config.beforeCallbackPhase((env: { "omniauth.origin": string }) => env["omniauth.origin"]);
    // @ts-expect-error Ruby's env is a Hash with String keys, not an Array
    config.beforeOptionsPhase((env: string[]) => env.length);
    config.setRequestValidationPhase(config.requestValidationPhase());
  });

  it("takes an object with call for a phase, and false for a hook only", () => {
    const config = OmniAuth.config();
    config.setBeforeRequestPhase((env) => env["omniauth.strategy"]);
    config.setBeforeRequestPhase({ call: (env) => env["omniauth.strategy"] });
    config.setOnFailure({
      call(env) {
        expectTypeOf(env).toEqualTypeOf<Record<string, unknown>>();
        return env["omniauth.error"];
      },
    });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'strategy' for a Hash
    config.setBeforeRequestPhase({ call: (env) => env.strategy() });
    config.setRequestValidationPhase(false);
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'call' for false
    config.setOnFailure(false);
  });
});
