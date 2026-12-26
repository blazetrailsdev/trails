import { expect, it } from "vitest";
import { buildRailsManifest } from "../../lib/api-compare/readiness-manifest.js";
import type { ApiManifest } from "../../lib/types.js";

it("joins each Rails method with its line and whether it is ported", () => {
  const method = (name: string, file: string, line: number) => ({ name, file, line });
  const instanceMethods = [method("a", "x.rb", 1), method("b", "x.rb", 2), method("c", "y.rb", 3)];
  const info = { name: "X", includes: [], extends: [], classMethods: [method("==", "x.rb", 4)] };
  const entity = (...own: object[]) => ({ ...info, classMethods: [], instanceMethods: own });
  const modules = {
    M: entity(),
    "M::ClassMethods": entity(method("d", "x.rb", 5)),
    "M::Y": entity(method("b", "x.rb", 6), method("d", "x.rb", 7)),
  };
  const lib = { classes: { "M::X": { ...info, instanceMethods } }, modules };
  const ruby = { packages: { lib, gem: lib } } as unknown as Pick<ApiManifest, "packages">;
  const missingMethods = [{ rubyName: "b" }, { rubyName: "d", level: "class" as const }];
  const files = [{ rubyFile: "x.rb", missingMethods }];
  const results = ["lib", "gem"].map((name) => ({ package: name, excludedFiles: ["y.rb"], files }));
  const paths = { lib: "/r/src/v8/lib", gem: "/r/gem/v1/lib" };
  const { version, entities } = buildRailsManifest(ruby, { results }, paths, "/r", "src/");
  expect([version, entities["M::X"].instance, entities["M::X"].class]).toEqual([
    "v8",
    {
      a: ["src/v8/lib/x.rb:1", "ported"],
      b: ["src/v8/lib/x.rb:2", "unported"],
      c: ["src/v8/lib/y.rb:3", "unported"],
    },
    { "==": ["src/v8/lib/x.rb:4", "skipped"] },
  ]);
  expect(entities["M::ClassMethods"].instance.d[1]).toBe("unported");
  expect(Object.values(entities["M::Y"].instance).map((m) => m[1])).toEqual(["unported", "ported"]);
});
