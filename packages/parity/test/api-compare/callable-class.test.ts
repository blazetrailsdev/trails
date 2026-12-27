import * as ts from "typescript-5";
import { describe, expect, it } from "vitest";

import {
  callableClassApplyTrap,
  isExportedAsCallableClass,
} from "../../lib/api-compare/callable-class.js";
import { extractFromProgram } from "../../lib/api-compare/extract-ts-api.js";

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

describe("callableClassApplyTrap", () => {
  function initializerIn(source: string): ts.Expression {
    const sourceFile = ts.createSourceFile("dimension.ts", source, ts.ScriptTarget.Latest, true);
    const statement = sourceFile.statements.find(ts.isVariableStatement)!;
    return statement.declarationList.declarations[0].initializer!;
  }

  it("answers the apply trap behind a cast, whose third parameter is the method's *args", () => {
    const trap = callableClassApplyTrap(
      initializerIn(`
        const DimensionFactory = new Proxy(Dimension, {
          apply(_target, _thisArg, args: unknown[]) { return new Dimension(...args); },
        }) as typeof Dimension & ((...args: unknown[]) => Dimension);
      `),
    )!;
    expect(trap.parameters.map((param) => param.name.getText())).toEqual([
      "_target",
      "_thisArg",
      "args",
    ]);
    expect(trap.body!.getText()).toContain("new Dimension(...args)");
  });

  it("answers nothing for a Proxy with no apply trap", () => {
    expect(callableClassApplyTrap(initializerIn(`const F = new Proxy(Dimension, {});`))).toBe(
      undefined,
    );
  });

  it("answers nothing for a function that is not a Proxy", () => {
    expect(callableClassApplyTrap(initializerIn(`const F = (...args) => args;`))).toBe(undefined);
  });
});

describe("extractFromProgram — a callable class", () => {
  it("records the apply trap as the module method of the class's name", () => {
    const file = "/p/dimension.ts";
    const source = `
      function buildDimensionFromObject(source: unknown): Dimension { return source as Dimension; }
      class Dimension { constructor(width: unknown, height: unknown) {} }
      /** @missingRailsCall length — PERMANENT */
      const DimensionFactory = new Proxy(Dimension, {
        /** @missingRailsCall first — PERMANENT */
        apply(_target, _thisArg, args: unknown[]): Dimension {
          switch (args.length) {
            case 2:
              return new Dimension(...(args as [unknown, unknown]));
            case 1:
              return buildDimensionFromObject(args[0]);
            default:
              throw new ArgumentError("Don't know how to construct a dimension");
          }
        },
      }) as typeof Dimension & ((...args: unknown[]) => Dimension);
      export { DimensionFactory as Dimension };
    `;
    const options = { target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext };
    const base = ts.createCompilerHost(options);
    const host: ts.CompilerHost = {
      ...base,
      getSourceFile: (name, version) =>
        name === file
          ? ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true)
          : base.getSourceFile(name, version),
      fileExists: (name) => name === file || base.fileExists(name),
      readFile: (name) => (name === file ? source : base.readFile(name)),
    };
    const info = extractFromProgram(ts.createProgram([file], options, host), "/p");
    const method = info.fileFunctions!["dimension.ts"].find((fn) => fn.name === "Dimension")!;
    expect(method.params).toEqual([{ name: "args", kind: "rest", type: "unknown[]" }]);
    expect(method.calls).toEqual(
      expect.arrayContaining(["constructor", "buildDimensionFromObject"]),
    );
    expect(method.callArgs?.map((site) => [site.name, site.args])).toEqual([
      ["constructor", ["*splat"]],
      ["buildDimensionFromObject", ["?"]],
    ]);
    expect(method.skeleton).toEqual([
      "ref:length",
      "if",
      "new:Dimension",
      "if",
      "ref:buildDimensionFromObject",
      "ref:get",
      "throw:ArgumentError",
      'msg:ArgumentError:["Don\'t know how to construct a dimension"]',
      "new:ArgumentError",
    ]);
    expect(method.missingRailsCalls).toEqual(["first"]);
    expect(info.classes["dimension.ts:Dimension"].name).toBe("Dimension");
  });
});
