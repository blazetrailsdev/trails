import { describe, expect, it } from "vitest";
import {
  renderRuntimePrivateMethods,
  unheldFiles,
} from "../../lib/api-compare/build-rails-privates-manifest.js";

const held = { "packages/activemodel/lib/api.ts": ["assignAttributes", "initDup"] };

describe("the committed copy of the Rails-private names", () => {
  it("holds every file of the manifest it was rendered from", () => {
    expect(unheldFiles(held, renderRuntimePrivateMethods(held))).toEqual([]);
  });

  it("names a changed package's files whose private methods are missing from it", () => {
    const files = {
      "packages/activemodel/lib/api.ts": ["assignAttributes", "initDup", "initInternals"],
      "packages/rack/lib/request.ts": ["splitHeader"],
    };
    expect(unheldFiles(files, renderRuntimePrivateMethods(held))).toEqual(Object.keys(files));
  });
});
