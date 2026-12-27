import { describe, expectTypeOf, it } from "vitest";
import type { ActionController } from "@blazetrails/actionpack";
import type { SafeBuffer } from "@blazetrails/activesupport";
import "../lib/helper.js";

type Helpers = (typeof ActionController.Base)["_helpers"];
const typeOnly = (_block: (helpers: Helpers) => void) => undefined;

describe("InertiaRails::Helper view types", () => {
  it("accepts the calls inertia:install writes into the layout", () => {
    typeOnly((helpers) => {
      expectTypeOf(helpers.inertiaSsrHead()).toEqualTypeOf<SafeBuffer | null | undefined>();
      expectTypeOf(helpers.inertiaSsrHead(() => "<title>Fallback</title>")).toEqualTypeOf<
        SafeBuffer | null | undefined | Promise<SafeBuffer | null>
      >();
      helpers.inertiaMetaTags({ defaultTitle: "Smoke" as string | SafeBuffer });
    });
  });
});
