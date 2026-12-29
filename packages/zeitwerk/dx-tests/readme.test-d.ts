import { Loader } from "@blazetrails/zeitwerk";
import { describe, expectTypeOf, it } from "vitest";

describe("Loader", () => {
  it("manages directories", () => {
    const loader = new Loader();
    loader.pushDir("app/models");
    loader.ignore("app/models/old");
    expectTypeOf(loader.setup()).not.toBeAny();
    expectTypeOf(loader.dirs()).not.toBeAny();
    expectTypeOf(loader.isReloadingEnabled()).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises Zeitwerk::Error: the root directory does not exist
    loader.pushDir(1);
  });
});
