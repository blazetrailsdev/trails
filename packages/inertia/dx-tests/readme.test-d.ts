import { InertiaRails } from "@blazetrails/inertia";
import { describe, expectTypeOf, it } from "vitest";

describe("InertiaRails", () => {
  it("types a prop by its block", () => {
    const deferred = InertiaRails.defer(async () => ({ total: 1 }));
    expectTypeOf(deferred).not.toBeAny();
    expectTypeOf(InertiaRails.optional(() => 1)).not.toEqualTypeOf(
      InertiaRails.optional(() => "a"),
    );
    expectTypeOf(InertiaRails.configure(() => 1)).toEqualTypeOf<number>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'call' for an Integer
    InertiaRails.configure(1);
  });
});
