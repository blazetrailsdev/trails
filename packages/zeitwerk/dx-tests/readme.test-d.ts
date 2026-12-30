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

describe("load callbacks", () => {
  const loader = new Loader();

  it("types the value and path of a named constant", () => {
    loader.onLoad("User", (value, abspath) => {
      expectTypeOf(value).toEqualTypeOf<unknown>();
      expectTypeOf(abspath).toEqualTypeOf<string>();
    });
    loader.onLoad("User", (klass: { boot(): void }) => klass.boot());
    // @ts-expect-error the second argument is a String
    loader.onUnload("User", (_value, abspath) => abspath.toFixed());
  });

  it("adds the constant path where every constant is watched", () => {
    loader.onLoad((cpath, value, abspath) => {
      expectTypeOf(cpath).toEqualTypeOf<string>();
      expectTypeOf(value).toEqualTypeOf<unknown>();
      expectTypeOf(abspath).toEqualTypeOf<string>();
    });
    loader.onUnload(":ANY", (cpath) => expectTypeOf(cpath).toEqualTypeOf<string>());
  });
});
