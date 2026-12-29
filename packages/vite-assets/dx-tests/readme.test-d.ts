import { ViteAssets, type Config, type Manifest } from "@blazetrails/vite-assets";
import { describe, expectTypeOf, it } from "vitest";

describe("ViteAssets", () => {
  it("answers its parts", () => {
    const vite = ViteAssets.instance();
    expectTypeOf(vite).toEqualTypeOf<ViteAssets>();
    expectTypeOf(ViteAssets.config()).toEqualTypeOf<Config>();
    expectTypeOf(ViteAssets.digest()).toEqualTypeOf<Promise<string>>();
    expectTypeOf(vite.manifest()).toEqualTypeOf<Manifest>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1+)
    ViteAssets.run();
  });
});
