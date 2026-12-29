import { Listen, type Listener } from "@blazetrails/listen";
import { describe, expectTypeOf, it } from "vitest";

describe("Listen.to", () => {
  it("yields the changed paths", () => {
    const listener = Listen.to("lib", { only: /\.ts$/ }, (modified, added, removed) => {
      expectTypeOf(modified).toEqualTypeOf<string[]>();
      expectTypeOf(added).toEqualTypeOf<string[]>();
      expectTypeOf(removed).toEqualTypeOf<string[]>();
    });
    expectTypeOf(listener).toEqualTypeOf<Listener>();
    expectTypeOf(listener.start()).toEqualTypeOf<Promise<void>>();
    expectTypeOf(listener.isPaused()).toEqualTypeOf<boolean>();
  });

  it("rejects a pattern that is not a Regexp", () => {
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'match?' for a String
    Listen.to("lib", { ignore: ".git" });
  });
});
