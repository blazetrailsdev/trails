import { InertiaRails, type DeferProp } from "@blazetrails/inertia";
import { Assertions, type TestResponse } from "@blazetrails/inertia/testing";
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

describe("Assertions.validateWithBlock", () => {
  const inertia = null as TestResponse | null;

  it("types the field its block is given", () => {
    Assertions.validateWithBlock(inertia, "props", (props) => props?.name === "Hello");
    Assertions.validateWithBlock(inertia, "component", (component: string) => component.length);
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'toFixed' for a String
    Assertions.validateWithBlock(inertia, "component", (component) => component?.toFixed());
  });
});
