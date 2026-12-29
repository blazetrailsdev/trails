import { Dotenv } from "@blazetrails/dotenv";
import { describe, expectTypeOf, it } from "vitest";

describe("Dotenv", () => {
  it("answers what it loaded", () => {
    expectTypeOf(Dotenv.load(".env", ".env.test")).toEqualTypeOf<Record<string, unknown>>();
    expectTypeOf(Dotenv.parse(".env")).toEqualTypeOf<Record<string, unknown>>();
    Dotenv.requireKeys("SERVICE_APP_ID");
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Integer into String
    Dotenv.load(1);
  });
});
