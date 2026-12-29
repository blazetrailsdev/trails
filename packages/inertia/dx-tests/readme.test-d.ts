import { InertiaRails, type DeferProp } from "@blazetrails/inertia";
import { describe, expectTypeOf, it } from "vitest";

describe("InertiaRails", () => {
  it("types a prop by its block", () => {
    const deferred = InertiaRails.defer(async () => ({ total: 1 }));
    expectTypeOf(deferred).toEqualTypeOf<DeferProp<{ total: number }>>();
    expectTypeOf(InertiaRails.optional(() => 1)).not.toEqualTypeOf(
      InertiaRails.optional(() => "a"),
    );
    expectTypeOf(InertiaRails.configure(() => 1)).toEqualTypeOf<number>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 1, expected 0)
    InertiaRails.configure(1);
  });
});
