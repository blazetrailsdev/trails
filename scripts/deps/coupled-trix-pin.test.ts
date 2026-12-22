import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { expect, it } from "vitest";

import { vendoredRoot } from "../../vendor/sources.js";
import { strayPins } from "./coupled-pins.js";
import { manifests } from "./workspace.js";

// lexxy's package.json names no trix: the ref states its version only in the
// dummy app's form, which loads it from a CDN. Reads vendor/, so it runs in
// rails-comparison.
it("trix in packages/lexxy is the version the vendored lexxy ref loads", async () => {
  const form = await getFs().readFile(
    getPath().join(vendoredRoot("lexxy"), "test/dummy/app/views/trix_posts/_form.html.erb"),
    "utf-8",
  );
  const versions = new Set([...form.matchAll(/trix@(\d+\.\d+\.\d+)/g)].map((m) => m[1]));
  expect(versions.size).toBe(1);
  const lexxy = (await manifests()).filter(({ dir }) => dir === "packages/lexxy");
  expect(lexxy[0].json.devDependencies).toHaveProperty("trix");
  expect(strayPins(lexxy, /^trix$/, [...versions][0])).toEqual([]);
});
