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
