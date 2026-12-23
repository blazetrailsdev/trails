import { describe, expect, it } from "vitest";

import { declaredRanges, railsNpmVersion, refOf, strayPins } from "./coupled-pins.js";
import { installedVersions, type Manifest, manifests } from "./workspace.js";

describe("npm pins coupled to a vendored ref", () => {
  it("@rails/* is the npm release of the vendored Rails ref in every manifest", async () => {
    const all = await manifests();
    expect(declaredRanges(all, /^@rails\//).size).toBeGreaterThan(0);
    expect(strayPins(all, /^@rails\//, railsNpmVersion(refOf("rails")))).toEqual([]);
  });

  it("@37signals/lexxy is the vendored lexxy ref in every manifest", async () => {
    const all = await manifests();
    expect(declaredRanges(all, /^@37signals\/lexxy$/).size).toBe(1);
    expect(strayPins(all, /^@37signals\/lexxy$/, refOf("lexxy").slice(1))).toEqual([]);
  });

  it("names each manifest whose pin strays", () => {
    const all: Manifest[] = [
      { dir: "packages/a", json: { name: "a", dependencies: { "@rails/x": "8.1.401" } } },
      { dir: "packages/b", json: { name: "b", devDependencies: { "@rails/x": "8.0.200" } } },
    ];
    expect(strayPins(all, /^@rails\//, "8.1.401")).toEqual([
      "packages/b: @rails/x@8.0.200, not 8.1.401",
    ]);
  });
});

describe("playwright", () => {
  it("is one version in every importer, so the browsers a job installs fit each smoke it runs", async () => {
    const installed = await installedVersions();
    const versions = ["playwright", "playwright-core"].flatMap((name) => [...installed.get(name)!]);
    expect([...new Set(versions)]).toHaveLength(1);
  });
});

describe("railsNpmVersion", () => {
  it.each([
    ["v8.1.4.1", "8.1.401"],
    ["v8.0.2", "8.0.200"],
    ["v5.0.0.rc1", "5.0.0-rc1"],
    ["v5.0.0.beta1.1", "5.0.0-beta1-1"],
    ["v5.0.0.alpha", "5.0.0-alpha"],
  ])("%s is %s", (ref, version) => {
    expect(railsNpmVersion(ref)).toBe(version);
  });
});
