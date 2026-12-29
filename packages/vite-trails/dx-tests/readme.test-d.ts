import type { SafeBuffer } from "@blazetrails/activesupport";
import { Assets, TagHelpers } from "@blazetrails/vite-trails";
import type { RackResponse } from "@blazetrails/rack";
import { describe, expectTypeOf, it } from "vitest";

type Host = ThisParameterType<typeof TagHelpers.viteClientTag>;

declare const view: Host;

describe("TagHelpers", () => {
  it("answers a tag, or nil where the server does not run", () => {
    expectTypeOf(TagHelpers.viteClientTag.call(view)).toEqualTypeOf<Promise<SafeBuffer | null>>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1)
    TagHelpers.viteAssetPath.call(view);
  });
});

describe("Assets", () => {
  it("serves", () => {
    expectTypeOf(new Assets(null).call({})).toEqualTypeOf<Promise<RackResponse>>();
  });
});
