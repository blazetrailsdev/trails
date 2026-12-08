import * as ts from "typescript-5";
import { describe, expect, it } from "vitest";

import { isExportedAsCallableClass } from "../../lib/api-compare/callable-class.js";

function classIn(source: string): [ts.ClassDeclaration, ts.SourceFile] {
  const sourceFile = ts.createSourceFile("dimension.ts", source, ts.ScriptTarget.Latest, true);
  return [sourceFile.statements.find(ts.isClassDeclaration)!, sourceFile];
}

describe("isExportedAsCallableClass", () => {
  it("credits a class exported under its own name through a Proxy", () => {
    const [node, sourceFile] = classIn(`
      class Dimension {}
      const DimensionFactory = new Proxy(Dimension, { apply() {} }) as typeof Dimension & (() => Dimension);
      export { DimensionFactory as Dimension };
    `);
    expect(isExportedAsCallableClass(node, sourceFile)).toBe(true);
  });

  it("leaves an unexported class alone", () => {
    const [node, sourceFile] = classIn(`
      class Dimension {}
      const DimensionFactory = new Proxy(Dimension, {});
    `);
    expect(isExportedAsCallableClass(node, sourceFile)).toBe(false);
  });

  it("does not credit a Proxy exported under another name", () => {
    const [node, sourceFile] = classIn(`
      class Dimension {}
      const DimensionFactory = new Proxy(Dimension, {});
      export { DimensionFactory as Size };
    `);
    expect(isExportedAsCallableClass(node, sourceFile)).toBe(false);
  });

  it("does not credit a Proxy over another class", () => {
    const [node, sourceFile] = classIn(`
      class Dimension {}
      const DimensionFactory = new Proxy(Other, {});
      export { DimensionFactory as Dimension };
    `);
    expect(isExportedAsCallableClass(node, sourceFile)).toBe(false);
  });
});
