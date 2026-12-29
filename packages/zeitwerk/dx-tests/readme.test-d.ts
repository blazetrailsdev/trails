import { Loader } from "@blazetrails/zeitwerk";
import { describe, expectTypeOf, it } from "vitest";

describe("Loader", () => {
  it("manages directories", () => {
    const loader = new Loader();
    loader.pushDir("app/models");
    loader.ignore("app/models/old");
    expectTypeOf(loader.setup()).toEqualTypeOf<Promise<void>>();
    expectTypeOf(loader.dirs()).toEqualTypeOf<
      readonly string[] | Readonly<Record<string, object>>
    >();
    expectTypeOf(loader.isReloadingEnabled()).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Integer into String
    loader.pushDir(1);
  });
});
