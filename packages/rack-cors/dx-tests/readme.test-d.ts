import { Cors } from "@blazetrails/rack-cors";
import type { RackResponse } from "@blazetrails/rack";
import { describe, expectTypeOf, it } from "vitest";

describe("Cors", () => {
  it("allows origins to reach resources", () => {
    const cors = new Cors(
      async () => [200, {}, []],
      (cors) => {
        cors.allow((resources) => {
          resources.origins("example.com", /localhost/);
          resources.resource("/api/*", { headers: "any", methods: ["get", "post"] });
        });
      },
    );
    expectTypeOf(cors.call({})).toEqualTypeOf<Promise<RackResponse>>();
    expectTypeOf(cors.isDebug()).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1..2)
    new Cors();
  });
});
