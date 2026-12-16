import { describe, expect, it } from "vitest";
import { getPath } from "@blazetrails/ruby-compat";
import { buildViews } from "../lib/build-views.js";

describe("buildViews on an example app", () => {
  it(
    "boots examples/twitter-clone, whose development environment joins Trails.root",
    { timeout: 60_000 },
    async () => {
      const cwd = getPath().resolve(import.meta.dirname, "../../../examples/twitter-clone");
      await expect(buildViews({ cwd })).resolves.toMatchObject({ count: 17 });
    },
  );
});
