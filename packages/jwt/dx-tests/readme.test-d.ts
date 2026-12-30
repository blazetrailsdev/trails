import { JWT, type SigningAlgorithm } from "@blazetrails/jwt";
import { describe, expectTypeOf, it } from "vitest";

type Segments = [payload: unknown, header: Record<string, unknown>];
declare const custom: SigningAlgorithm;

describe("JWT.encode", () => {
  it("answers the token, for any payload", () => {
    expectTypeOf(JWT.encode({ data: "test" }, null, "none")).toEqualTypeOf<string>();
    expectTypeOf(
      JWT.encode({ data: "test" }, "my$ecretK3y", "HS256", { typ: "JWT" }),
    ).toEqualTypeOf<string>();
  });

  it("takes an algorithm object, as JWA.resolve does", () => {
    expectTypeOf(JWT.encode({ data: "test" }, "secret", custom)).toEqualTypeOf<string>();
  });

  it("rejects an algorithm that is neither a name nor a signing algorithm", () => {
    // @ts-expect-error Ruby raises ArgumentError: Custom algorithms are required to include JWT::JWA::SigningAlgorithm
    JWT.encode({ data: "test" }, "secret", 256);
  });
});

describe("JWT.decode", () => {
  it("answers the payload and the header", () => {
    const token = JWT.encode({ data: "test" }, "secret", "HS256");
    expectTypeOf(
      JWT.decode(token, "secret", true, { algorithm: "HS256" }),
    ).toEqualTypeOf<Segments>();
    expectTypeOf(JWT.decode(token, null, false)).toEqualTypeOf<Segments>();
  });

  it("is a promise only where the key set is loaded asynchronously", () => {
    const jwks = async () => ({ keys: [] });
    expectTypeOf(JWT.decode("a.b.c", null, true, { algorithms: ["RS512"], jwks })).toEqualTypeOf<
      Promise<Segments>
    >();
  });

  it("takes a header that may be missing, and rejects a token that is not a string", () => {
    const authorization = undefined as string | undefined;
    expectTypeOf(JWT.decode(authorization, "secret")).toEqualTypeOf<Segments>();
    // @ts-expect-error Ruby raises ArgumentError: Provided JWT must be a String
    JWT.decode({ token: "a.b.c" }, "secret");
  });
});

describe("a jwks loader", () => {
  it("types the options it is called with", () => {
    JWT.decode("a.b.c", null, true, {
      algorithms: ["RS512"],
      jwks: async (options) => {
        expectTypeOf(options.kid).toEqualTypeOf<string | null | undefined>();
        expectTypeOf(options.kidNotFound).toEqualTypeOf<boolean | undefined>();
        // @ts-expect-error options[:invalidate] is a boolean, or nil
        options.invalidate?.toFixed();
        return { keys: [] };
      },
    });
  });
});
