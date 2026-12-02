import { describe, expect, it } from "vitest";
import { countText, exceedances, main, tighten } from "../lib/module-count.js";

describe("module-count", () => {
  it("counts new Module, superMethod and a Module import, multi-line imports once", () => {
    const text = [
      "import {",
      "  include,",
      "  Module,",
      '} from "@blazetrails/ruby-compat";',
      'import { type Module as M } from "@blazetrails/ruby-compat";',
      'import { ModuleError } from "@blazetrails/ruby-compat";',
      'export { Module } from "@blazetrails/ruby-compat";',
      'import { Module, include } from "@blazetrails/ruby-compat/include";',
      "const mod = new Module(), other = new Module<T>();",
      'mod.superMethod(this, "foo")!(); mod?.superMethod (this, "bar");',
    ].join("\n");
    expect(countText(text)).toEqual({
      newModule: 2,
      superMethod: 2,
      moduleImport: 4,
      extendsModule: 0,
    });
  });

  it("counts a Module import from activesupport and a class that extends Module", () => {
    const text = [
      'import { Module, include } from "@blazetrails/activesupport";',
      'import { type Module as M } from "@blazetrails/activesupport/concern";',
      'import { ModuleError } from "@blazetrails/activesupport";',
      'import { Module } from "@blazetrails/activemodel";',
      "export class LazilyDefineAttributes extends Module {}",
      "class Other extends ModuleBase {}",
      "function f<T extends Module>(mod: T): void {}",
      "interface X extends Module {}",
    ].join("\n");
    expect(countText(text)).toEqual({
      newModule: 0,
      superMethod: 0,
      moduleImport: 2,
      extendsModule: 1,
    });
  });

  it("flags a rise, including a package with no mark row", () => {
    const marks = { a: { newModule: 2, superMethod: 0, moduleImport: 1, extendsModule: 0 } };
    const current = {
      a: { newModule: 3, superMethod: 0, moduleImport: 1, extendsModule: 0 },
      b: { newModule: 0, superMethod: 1, moduleImport: 0, extendsModule: 0 },
    };
    expect(exceedances(marks, current)).toEqual([
      { pkg: "a", kind: "newModule", mark: 2, current: 3 },
      { pkg: "b", kind: "superMethod", mark: 0, current: 1 },
    ]);
  });

  it("tightens marks down only and drops a burnt-down row", () => {
    const marks = {
      a: { newModule: 2, superMethod: 1, moduleImport: 1, extendsModule: 0 },
      b: { newModule: 1, superMethod: 0, moduleImport: 0, extendsModule: 0 },
    };
    const current = { a: { newModule: 5, superMethod: 0, moduleImport: 1, extendsModule: 0 } };
    expect(tighten(marks, current)).toEqual({
      a: { newModule: 2, superMethod: 0, moduleImport: 1, extendsModule: 0 },
    });
  });

  it("passes on the working tree", async () => {
    await expect(main()).resolves.toMatch(/^module-count gate: OK/);
  });
});
