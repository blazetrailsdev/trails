import { expect, it } from "vitest";
import { buildRailsManifest } from "../../lib/api-compare/readiness-manifest.js";
import type { ApiManifest } from "../../lib/types.js";

it("joins each Rails method with its line and whether it is ported", () => {
  const method = (name: string, file: string, line: number) => ({ name, file, line });
  const instanceMethods = [method("a", "x.rb", 1), method("b", "x.rb", 2), method("c", "y.rb", 3)];
  const info = { name: "X", includes: [], extends: [], classMethods: [method("==", "x.rb", 4)] };
  const lib = { classes: { "M::X": { ...info, instanceMethods } }, modules: {} };
  const ruby = { packages: { lib, gem: lib } } as unknown as Pick<ApiManifest, "packages">;
  const files = [{ rubyFile: "x.rb", missingMethods: [{ rubyName: "b", rubyModule: "M::X" }] }];
  const results = ["lib", "gem"].map((name) => ({ package: name, excludedFiles: ["y.rb"], files }));
  const paths = { lib: "/r/vendor/rails/v8/lib", gem: "/r/vendor/gem/v1/lib" };
  const { version, entities } = buildRailsManifest(ruby, { results }, paths, "/r");
  expect([version, entities["M::X"].instance, entities["M::X"].class]).toEqual([
    "v8",
    {
      a: ["vendor/rails/v8/lib/x.rb:1", "ported"],
      b: ["vendor/rails/v8/lib/x.rb:2", "unported"],
      c: ["vendor/rails/v8/lib/y.rb:3", "unported"],
    },
    { "==": ["vendor/rails/v8/lib/x.rb:4", "skipped"] },
  ]);
});
