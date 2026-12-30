import type { ViewAssigns } from "@blazetrails/actionview";
import type {} from "@blazetrails/devise";
import { describe, expectTypeOf, it } from "vitest";

declare module "@blazetrails/devise" {
  interface DeviseResource {
    username: string;
  }
}

describe("an app's own columns in an overridden devise view", () => {
  it("reads a column the app adds to DeviseResource", () => {
    type Resource = ReturnType<ViewAssigns["devise/registrations"]["resource"]>;
    expectTypeOf<Resource["username"]>().toEqualTypeOf<string>();
    expectTypeOf<Resource["email"]>().toEqualTypeOf<string>();
    // @ts-expect-error a column no one declares
    expectTypeOf<Resource["nickname"]>();
  });
});
