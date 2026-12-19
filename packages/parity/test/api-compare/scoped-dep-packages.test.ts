import { describe, expect, it } from "vitest";

import { buildEntitiesByName, depPackageOf } from "../../lib/api-compare/compare.js";
import { orderManifestPackages, splitDepPackages } from "../../lib/api-compare/extract-ts-api.js";
import type { ApiManifest, ClassInfo, PackageInfo } from "../../lib/types.js";

const klass = (name: string, file: string): ClassInfo =>
  ({ name, file, includes: [], instanceMethods: [], classMethods: [] }) as unknown as ClassInfo;

const pkgWith = (entity: ClassInfo): PackageInfo => ({
  classes: { [entity.name]: entity },
  modules: {},
});

describe("scoped manifest depPackages", () => {
  it("holds only the scope in packages and supplies dependency entities", () => {
    const base = klass("Base", "base.ts");
    const model = klass("Model", "model.ts");
    const manifest: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: { activerecord: pkgWith(base), activemodel: pkgWith(model) },
    } as ApiManifest;

    splitDepPackages(manifest, ["activemodel"]);

    expect(Object.keys(manifest.packages)).toEqual(["activerecord"]);
    expect(manifest.depPackages?.activemodel?.classes.Model).toBe(model);
    expect(depPackageOf(manifest, "activemodel")?.classes.Model).toBe(model);
    expect(depPackageOf(manifest, "activerecord")?.classes.Base).toBe(base);

    const foreign = new Set<ClassInfo>();
    const entities = buildEntitiesByName("activerecord", manifest, foreign, undefined, [
      "activemodel",
    ]);
    expect(entities.get("Base")).toEqual([base]);
    expect(entities.get("Model")).toEqual([model]);
    expect(foreign.has(model)).toBe(true);
  });

  it("leaves an unscoped manifest without depPackages", () => {
    const manifest = { source: "typescript", generatedAt: "", packages: {} } as ApiManifest;
    splitDepPackages(manifest, []);
    expect(manifest.depPackages).toBeUndefined();
  });
});

describe("manifest package order", () => {
  it("follows the extraction list, not cache-hit order", () => {
    const manifest: ApiManifest = {
      source: "typescript",
      generatedAt: "",
      packages: {
        actionview: pkgWith(klass("TestCase", "test-case.ts")),
        actiondispatch: pkgWith(klass("Integration", "testing/integration.ts")),
      },
    } as ApiManifest;

    orderManifestPackages(manifest, ["actiondispatch", "actionview"]);

    expect(Object.keys(manifest.packages)).toEqual(["actiondispatch", "actionview"]);
  });
});
