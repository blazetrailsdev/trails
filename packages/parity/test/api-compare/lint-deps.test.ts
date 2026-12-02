import { describe, it, expect, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as ts from "typescript-5";
import {
  collectDirectImports,
  collectImportAliases,
  collectTaintedSymbols,
  declaredConstantName,
  isImportFromPackage,
  isUnportedRubyRef,
  methodUsesDepImport,
  moduleFunctionOwner,
  rubyRefSpellings,
  visitMethodDeclarations,
} from "../../lib/api-compare/lint-deps.js";

function makeSourceFile(source: string): ts.SourceFile {
  return ts.createSourceFile("virtual.ts", source, ts.ScriptTarget.Latest, true);
}

function firstMethod(sf: ts.SourceFile): ts.Node {
  let found: ts.Node | undefined;
  const visit = (n: ts.Node) => {
    if (found) return;
    if (ts.isMethodDeclaration(n) || ts.isFunctionDeclaration(n) || ts.isArrowFunction(n)) {
      found = n;
      return;
    }
    ts.forEachChild(n, visit);
  };
  ts.forEachChild(sf, visit);
  if (!found) throw new Error("no method found");
  return found;
}

function firstVariableStatement(sf: ts.SourceFile): ts.VariableStatement {
  let found: ts.VariableStatement | undefined;
  ts.forEachChild(sf, (n) => {
    if (!found && ts.isVariableStatement(n)) found = n;
  });
  if (!found) throw new Error("no variable statement found");
  return found;
}

const DEP = "arel";

describe("methodUsesDepImport — type-position filtering", () => {
  it("body-cast (as Imported) does NOT count as usage", () => {
    const sf = makeSourceFile(`
      function foo(x: unknown) { return (x as Nodes); }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), DEP, sf)).toBe(false);
  });

  it("return type annotation COUNTS (signature is part of the API)", () => {
    const sf = makeSourceFile(`
      function foo(): Nodes { throw new Error(); }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), DEP, sf)).toBe(true);
  });

  it("parameter type annotation COUNTS", () => {
    const sf = makeSourceFile(`
      function foo(x: ArelTable): void {}
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["ArelTable"]), new Set(), DEP, sf)).toBe(true);
  });

  it("generic type arg in return type COUNTS", () => {
    const sf = makeSourceFile(`
      function foo(): Promise<Nodes> { return Promise.resolve(null as any); }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), DEP, sf)).toBe(true);
  });

  it("body old-style type assertion <Imported>x does NOT count", () => {
    const sf = makeSourceFile(`
      function foo(x: unknown) { return <Nodes>x; }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), DEP, sf)).toBe(false);
  });

  it("body satisfies expression does NOT count", () => {
    const sf = makeSourceFile(`
      function foo(x: unknown) { return x satisfies Nodes; }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), DEP, sf)).toBe(false);
  });

  it("type predicate (x is T) in return type COUNTS", () => {
    const sf = makeSourceFile(`
      function foo(x: unknown): x is Nodes { return true; }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), DEP, sf)).toBe(true);
  });

  it("body-local variable type annotation does NOT count", () => {
    const sf = makeSourceFile(`
      function foo() { let x: ArelTable; }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["ArelTable"]), new Set(), DEP, sf)).toBe(false);
  });

  it("real property access call DOES count", () => {
    const sf = makeSourceFile(`
      function foo(x: unknown) { return Nodes.create(x); }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), DEP, sf)).toBe(true);
  });

  it("new expression DOES count", () => {
    const sf = makeSourceFile(`
      function foo() { return new ArelTable("x"); }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["ArelTable"]), new Set(), DEP, sf)).toBe(true);
  });

  it("bare call expression DOES count", () => {
    const sf = makeSourceFile(`
      function foo() { return arelTable("x"); }
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(), new Set(["arelTable"]), DEP, sf)).toBe(true);
  });
});

describe("methodUsesDepImport — collectRefs mode", () => {
  it("records runtime references to imported names", () => {
    const sf = makeSourceFile(`
      function foo(x: unknown) { return new OuterJoin(x); }
    `);
    const node = firstMethod(sf);
    const refs = new Set<string>();
    methodUsesDepImport(node, new Set(["OuterJoin"]), new Set(), DEP, sf, node, undefined, refs);
    expect([...refs]).toEqual(["OuterJoin"]);
  });

  it("resolves Namespace.Member to the leaf member name", () => {
    const sf = makeSourceFile(`
      function foo() { return new Nodes.OuterJoin(); }
    `);
    const node = firstMethod(sf);
    const refs = new Set<string>();
    methodUsesDepImport(node, new Set(["Nodes"]), new Set(), DEP, sf, node, undefined, refs);
    expect(refs.has("OuterJoin")).toBe(true);
    expect(refs.has("Nodes")).toBe(false);
  });

  it("does not record body-only type-position references", () => {
    const sf = makeSourceFile(`
      function foo(x: unknown) { return (x as OuterJoin); }
    `);
    const node = firstMethod(sf);
    const refs = new Set<string>();
    methodUsesDepImport(node, new Set(["OuterJoin"]), new Set(), DEP, sf, node, undefined, refs);
    expect(refs.size).toBe(0);
  });

  it("does record signature-position references", () => {
    const sf = makeSourceFile(`
      function foo(): OuterJoin { return null as any; }
    `);
    const node = firstMethod(sf);
    const refs = new Set<string>();
    methodUsesDepImport(node, new Set(["OuterJoin"]), new Set(), DEP, sf, node, undefined, refs);
    expect([...refs]).toEqual(["OuterJoin"]);
  });

  it("collects multiple distinct references", () => {
    const sf = makeSourceFile(`
      function foo() { return new OuterJoin(new Equality(), And()); }
    `);
    const node = firstMethod(sf);
    const refs = new Set<string>();
    methodUsesDepImport(
      node,
      new Set(["OuterJoin", "Equality", "And"]),
      new Set(),
      DEP,
      sf,
      node,
      undefined,
      refs,
    );
    expect(new Set(refs)).toEqual(new Set(["OuterJoin", "Equality", "And"]));
  });

  it("yields empty refs when method is lint-deps-ignored", () => {
    const sf = makeSourceFile(`
      // lint-deps-ignore: arel — uses raw SQL
      function foo() { return new OuterJoin(); }
    `);
    const node = firstMethod(sf);
    const refs = new Set<string>();
    methodUsesDepImport(node, new Set(["OuterJoin"]), new Set(), DEP, sf, node, undefined, refs);
    expect(refs.size).toBe(0);
  });
});

describe("methodUsesDepImport — import-alias resolution", () => {
  const AM = "@blazetrails/activemodel";

  it("records an aliased identifier under its exported name", () => {
    const sf = makeSourceFile(`
      import { Attribute as ModelAttribute } from "${AM}";
      function foo() { return new ModelAttribute(); }
    `);
    const node = firstMethod(sf);
    const aliasMap = collectImportAliases(sf, AM);
    const refs = new Set<string>();
    methodUsesDepImport(
      node,
      new Set(["ModelAttribute"]),
      new Set(),
      "activemodel",
      sf,
      node,
      undefined,
      refs,
      aliasMap,
    );
    expect(refs.has("Attribute")).toBe(true);
    expect(refs.has("ModelAttribute")).toBe(false);
  });

  it("records the aliased class name for a static access base", () => {
    const sf = makeSourceFile(`
      import { Attribute as AMAttribute } from "${AM}";
      function foo() { return AMAttribute.withCastValue("a", 1, null); }
    `);
    const node = firstMethod(sf);
    const aliasMap = collectImportAliases(sf, AM);
    const refs = new Set<string>();
    methodUsesDepImport(
      node,
      new Set(["AMAttribute"]),
      new Set(),
      "activemodel",
      sf,
      node,
      undefined,
      refs,
      aliasMap,
    );
    expect(refs.has("Attribute")).toBe(true);
    expect(refs.has("AMAttribute")).toBe(false);
  });

  it("still records the leaf for a non-aliased namespace-style member access", () => {
    const sf = makeSourceFile(`
      import { Nodes } from "@blazetrails/arel";
      function foo() { return new Nodes.OuterJoin(); }
    `);
    const node = firstMethod(sf);
    const aliasMap = collectImportAliases(sf, "@blazetrails/arel");
    const refs = new Set<string>();
    methodUsesDepImport(
      node,
      new Set(["Nodes"]),
      new Set(),
      "arel",
      sf,
      node,
      undefined,
      refs,
      aliasMap,
    );
    expect(refs.has("OuterJoin")).toBe(true);
    expect(refs.has("Nodes")).toBe(false);
  });
});

describe("methodUsesDepImport — lint-deps-ignore annotation", () => {
  it("opt-out comment above method marks as covered", () => {
    const sf = makeSourceFile(`
      // lint-deps-ignore: arel — uses raw SQL; no Arel needed
      function foo() {}
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), "arel", sf)).toBe(true);
  });

  it("opt-out for wrong dep does NOT mark as covered", () => {
    const sf = makeSourceFile(`
      // lint-deps-ignore: activesupport
      function foo() {}
    `);
    const node = firstMethod(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), "arel", sf)).toBe(false);
  });

  it("opt-out above const arrow function works (anchor = VariableStatement)", () => {
    const sf = makeSourceFile(`
      // lint-deps-ignore: arel — uses raw SQL
      const foo = () => {};
    `);
    const node = firstMethod(sf);
    const anchor = firstVariableStatement(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), "arel", sf, anchor)).toBe(true);
  });

  it("opt-out for wrong dep on arrow function does NOT cover", () => {
    const sf = makeSourceFile(`
      // lint-deps-ignore: activesupport
      const foo = () => {};
    `);
    const node = firstMethod(sf);
    const anchor = firstVariableStatement(sf);
    expect(methodUsesDepImport(node, new Set(["Nodes"]), new Set(), "arel", sf, anchor)).toBe(
      false,
    );
  });
});

describe("isImportFromPackage", () => {
  const pkg = "@blazetrails/activesupport";
  it("matches the package root exactly", () => {
    expect(isImportFromPackage(pkg, pkg)).toBe(true);
  });
  it("matches subpath imports", () => {
    expect(isImportFromPackage(`${pkg}/message-verifier`, pkg)).toBe(true);
    expect(isImportFromPackage(`${pkg}/temporal`, pkg)).toBe(true);
  });
  it("does not match a different package with a shared prefix", () => {
    expect(isImportFromPackage("@blazetrails/activesupporting", pkg)).toBe(false);
    expect(isImportFromPackage("@blazetrails/activerecord", pkg)).toBe(false);
  });
  it("does not match unrelated specifiers", () => {
    expect(isImportFromPackage("typescript", pkg)).toBe(false);
    expect(isImportFromPackage("./local", pkg)).toBe(false);
  });
});

describe("rubyRefSpellings", () => {
  it("answers a Ruby dep ref by its leaf or by its whole path joined", () => {
    expect(rubyRefSpellings("ActiveSupport::JSON")).toEqual([
      "json",
      "json",
      "_json",
      "activesupportjson",
    ]);
    expect(rubyRefSpellings("ActiveModel::Type::Binary::Data")).toContain("data");
  });

  it("answers nothing for a namespace root or a method ref", () => {
    expect(rubyRefSpellings("ActiveSupport")).toEqual([]);
    expect(rubyRefSpellings("arel_table")).toEqual([]);
  });
});

describe("isUnportedRubyRef", () => {
  it("is true for the Zeitwerk load interlock and nothing else", () => {
    expect(isUnportedRubyRef("ActiveSupport::Dependencies")).toBe(true);
    expect(isUnportedRubyRef("ActiveSupport::Benchmark")).toBe(false);
  });
});

describe("collectTaintedSymbols — transitive dep usage", () => {
  const tmpDirs: string[] = [];
  afterEach(() => {
    while (tmpDirs.length) {
      const d = tmpDirs.pop()!;
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  function writePkg(files: Record<string, string>): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lint-deps-"));
    tmpDirs.push(dir);
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    }
    return dir;
  }

  function programFor(dir: string): ts.Program {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".ts")) files.push(p);
      }
    };
    walk(dir);
    return ts.createProgram(files, {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      noEmit: true,
      skipLibCheck: true,
    });
  }

  it("credits an imported module function to the module its file mirrors", () => {
    const dir = writePkg({
      "type.ts": `
        export class ValueType {}
        export function defaultValue() { return new ValueType(); }
      `,
      "consumer.ts": `
        import { ValueType, defaultValue } from "./type.js";
        export const procForBinds = () => [defaultValue(), new ValueType()];
      `,
    });
    const program = programFor(dir);
    const checker = program.getTypeChecker();
    const consumerSf = program.getSourceFiles().find((sf) => sf.fileName.endsWith("consumer.ts"))!;
    const owners = new Map<string, string | null>();
    const visit = (n: ts.Node) => {
      if (ts.isIdentifier(n) && (ts.isCallExpression(n.parent) || ts.isNewExpression(n.parent))) {
        owners.set(n.text, moduleFunctionOwner(n, checker));
      }
      ts.forEachChild(n, visit);
    };
    visit(consumerSf);
    expect(owners.get("defaultValue")).toBe("type");
    expect(owners.get("ValueType")).toBe(null);
  });

  it("records the module of an imported module function as a ref of the calling method", () => {
    const dir = writePkg({
      "attribute-set.ts": `
        export class Builder {}
        export const fromHash = () => new Builder();
        const local = () => 1;
        export const aliased = local;
      `,
      "consumer.ts": `
        import { Builder, fromHash, aliased } from "./attribute-set.js";
        export class Model {
          attributes() { return [fromHash(), new Builder(), aliased()]; }
        }
      `,
    });
    const program = programFor(dir);
    const consumerSf = program.getSourceFiles().find((sf) => sf.fileName.endsWith("consumer.ts"))!;
    let method: ts.Node | undefined;
    const find = (n: ts.Node) => {
      if (ts.isMethodDeclaration(n)) method = n;
      ts.forEachChild(n, find);
    };
    find(consumerSf);
    const collect = (transitive?: {
      checker: ts.TypeChecker;
      taintedSymbols: Set<ts.Symbol>;
      depRoot?: string;
    }) => {
      const refs = new Set<string>();
      methodUsesDepImport(
        method!,
        new Set(["Builder", "fromHash", "aliased"]),
        new Set(),
        "activemodel",
        consumerSf,
        method,
        transitive,
        refs,
      );
      return [...refs].sort();
    };
    expect(collect({ checker: program.getTypeChecker(), taintedSymbols: new Set() })).toEqual([
      "Builder",
      "aliased",
      "attributeset",
      "fromHash",
    ]);
    expect(collect()).toEqual(["Builder", "aliased", "fromHash"]);
    const checker = program.getTypeChecker();
    expect(collect({ checker, taintedSymbols: new Set(), depRoot: dir + path.sep })).toContain(
      "attributeset",
    );
    expect(
      collect({
        checker,
        taintedSymbols: new Set(),
        depRoot: path.join(dir, "elsewhere") + path.sep,
      }),
    ).toEqual(["Builder", "aliased", "fromHash"]);
  });

  it("records an imported constant under the name it is declared by", () => {
    const dir = writePkg({
      "dep/binary.ts": `
        export class Data {}
      `,
      "dep/duration.ts": `
        export class ParsingError extends Error {}
        export class ISO8601Parser { static ParsingError = ParsingError; }
        export class Duration { static ISO8601Parser = ISO8601Parser; }
      `,
      "dep/index.ts": `
        export { Data as BinaryData } from "./binary.js";
        export { Duration } from "./duration.js";
        export namespace SerializeCastValue {
          export function serialize(value: unknown) { return value; }
        }
        export const Nodes = { Not: class {} };
      `,
      "consumer.ts": `
        import { BinaryData, Duration, Nodes, SerializeCastValue } from "./dep/index.js";
        export function textToDatabaseType(value: unknown) { return new BinaryData(); }
        export function valuesList(value: unknown) { return SerializeCastValue.serialize(value); }
        export function castValue(error: unknown) {
          return error instanceof Duration.ISO8601Parser.ParsingError;
        }
        export function invert() { return new Nodes.Not(); }
      `,
    });
    const program = programFor(dir);
    const checker = program.getTypeChecker();
    const consumerSf = program.getSourceFiles().find((sf) => sf.fileName.endsWith("consumer.ts"))!;
    const imported = new Set(["BinaryData", "Duration", "Nodes", "SerializeCastValue"]);
    const refsOf = (name: string, transitive?: { checker: ts.TypeChecker }) => {
      const fn = consumerSf.statements.find(
        (stmt): stmt is ts.FunctionDeclaration =>
          ts.isFunctionDeclaration(stmt) && stmt.name?.text === name,
      )!;
      const refs = new Set<string>();
      methodUsesDepImport(
        fn,
        imported,
        new Set(),
        "activemodel",
        consumerSf,
        fn,
        transitive && { ...transitive, taintedSymbols: new Set() },
        refs,
      );
      return [...refs].sort();
    };
    expect(refsOf("textToDatabaseType", { checker })).toEqual(["BinaryData", "Data"]);
    expect(refsOf("textToDatabaseType")).toEqual(["BinaryData"]);
    expect(refsOf("valuesList", { checker })).toEqual(["SerializeCastValue", "serialize"]);
    expect(refsOf("valuesList")).toEqual(["serialize"]);
    expect(refsOf("castValue", { checker })).toEqual(["Duration", "ISO8601Parser", "ParsingError"]);
    expect(refsOf("invert", { checker })).toEqual(["Nodes", "Not"]);

    const bare = consumerSf.statements
      .filter(ts.isFunctionDeclaration)
      .map((fn) => fn.name!)
      .map((id) => declaredConstantName(id, checker));
    expect(bare).toEqual([null, null, null, null]);
  });

  it("credits a method that calls a same-package wrapper of the dep", () => {
    const pkg = "@blazetrails/activesupport";
    const dir = writePkg({
      "helper.ts": `
        import { getAsyncContext } from "${pkg}";
        export function executionContextId() { return getAsyncContext().getStore() ?? 0; }
      `,
      "consumer.ts": `
        import { executionContextId } from "./helper.js";
        export class Pool {
          checkout() { return executionContextId(); }
        }
      `,
    });
    const program = programFor(dir);
    const { tainted } = collectTaintedSymbols(program, dir, pkg, [], "activesupport");
    const helperSf = program.getSourceFiles().find((sf) => sf.fileName.endsWith("helper.ts"))!;
    const consumerSf = program.getSourceFiles().find((sf) => sf.fileName.endsWith("consumer.ts"))!;
    const checker = program.getTypeChecker();

    // Helper's exported function is tainted (direct use).
    const helperFn = helperSf.statements.find((s): s is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(s),
    )!;
    const helperSym = checker.getSymbolAtLocation(helperFn.name!)!;
    expect(tainted.has(helperSym)).toBe(true);

    // Consumer's checkout() method body references the tainted helper.
    let checkoutBody: ts.Node | undefined;
    const findCheckout = (n: ts.Node) => {
      if (
        ts.isMethodDeclaration(n) &&
        n.name &&
        ts.isIdentifier(n.name) &&
        n.name.text === "checkout"
      ) {
        checkoutBody = n;
      }
      ts.forEachChild(n, findCheckout);
    };
    ts.forEachChild(consumerSf, findCheckout);
    expect(
      methodUsesDepImport(
        checkoutBody!,
        collectDirectImports(consumerSf, pkg),
        new Set(),
        "activesupport",
        consumerSf,
        checkoutBody,
        { checker, taintedSymbols: tainted },
      ),
    ).toBe(true);
  });

  it("propagates taint through a chain of wrappers (fixed point)", () => {
    const pkg = "@blazetrails/activesupport";
    const dir = writePkg({
      "a.ts": `
        import { getAsyncContext } from "${pkg}";
        export function a() { return getAsyncContext(); }
      `,
      "b.ts": `
        import { a } from "./a.js";
        export function b() { return a(); }
      `,
      "c.ts": `
        import { b } from "./b.js";
        export function c() { return b(); }
      `,
    });
    const program = programFor(dir);
    const { tainted } = collectTaintedSymbols(program, dir, pkg, [], "activesupport");
    const checker = program.getTypeChecker();
    for (const f of ["a.ts", "b.ts", "c.ts"]) {
      const sf = program.getSourceFiles().find((s) => s.fileName.endsWith(f))!;
      const fn = sf.statements.find((s): s is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(s),
      )!;
      expect(tainted.has(checker.getSymbolAtLocation(fn.name!)!)).toBe(true);
    }
  });

  it("does not taint a function that calls an unrelated helper", () => {
    const pkg = "@blazetrails/activesupport";
    const dir = writePkg({
      "unrelated.ts": `export function noop() { return 0; }`,
      "consumer.ts": `
        import { noop } from "./unrelated.js";
        export function caller() { return noop(); }
      `,
    });
    const program = programFor(dir);
    const { tainted } = collectTaintedSymbols(program, dir, pkg, [], "activesupport");
    expect(tainted.size).toBe(0);
  });

  it("taints a module-level constant whose initializer uses the dep", () => {
    const pkg = "@blazetrails/activemodel";
    const dir = writePkg({
      "helper.ts": `
        import { BooleanType } from "${pkg}";
        export const booleanType = new BooleanType();
      `,
    });
    const program = programFor(dir);
    const { tainted } = collectTaintedSymbols(program, dir, pkg, [], "activemodel");
    const sf = program.getSourceFiles().find((s) => s.fileName.endsWith("helper.ts"))!;
    const stmt = sf.statements.find((s): s is ts.VariableStatement => ts.isVariableStatement(s))!;
    const decl = stmt.declarationList.declarations[0];
    const sym = program.getTypeChecker().getSymbolAtLocation(decl.name)!;
    expect(tainted.has(sym)).toBe(true);
  });

  it("does not taint wrappers that opt out via lint-deps-ignore", () => {
    // A helper that declares it intentionally does NOT use the dep
    // (e.g. raw-SQL path) must not poison callers via the taint set.
    const pkg = "@blazetrails/arel";
    const dir = writePkg({
      "helper.ts": `
        // lint-deps-ignore: arel — uses raw SQL; no Arel needed
        export function rawSqlHelper() { return "SELECT 1"; }
      `,
    });
    const program = programFor(dir);
    const { tainted } = collectTaintedSymbols(program, dir, pkg, [], "arel");
    expect(tainted.size).toBe(0);
  });

  it("records tainted-symbol names in collectRefs", () => {
    const pkg = "@blazetrails/activesupport";
    const dir = writePkg({
      "helper.ts": `
        import { getAsyncContext } from "${pkg}";
        export function executionContextId() { return getAsyncContext(); }
      `,
      "consumer.ts": `
        import { executionContextId } from "./helper.js";
        export function checkout() { return executionContextId(); }
      `,
    });
    const program = programFor(dir);
    const { tainted } = collectTaintedSymbols(program, dir, pkg, [], "activesupport");
    const checker = program.getTypeChecker();
    const consumerSf = program.getSourceFiles().find((sf) => sf.fileName.endsWith("consumer.ts"))!;
    const importedNames = collectDirectImports(consumerSf, pkg);
    const fn = consumerSf.statements.find((s): s is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(s),
    )!;
    const refs = new Set<string>();
    methodUsesDepImport(
      fn,
      importedNames,
      new Set(),
      "activesupport",
      consumerSf,
      fn,
      { checker, taintedSymbols: tainted },
      refs,
    );
    expect(refs.has("executionContextId")).toBe(true);
  });

  it("credits a wrapper sent through its own .call", () => {
    const pkg = "@blazetrails/arel";
    const dir = writePkg({
      "query-methods.ts": `
        import { sql } from "${pkg}";
        export function arelColumn(this: unknown, field: string) { return sql(field); }
        export function arelColumnAliasesFromHash(this: unknown, key: string) {
          return arelColumn.call(this, key);
        }
      `,
    });
    const program = programFor(dir);
    const { tainted } = collectTaintedSymbols(program, dir, pkg, [], "arel");
    const sf = program.getSourceFiles().find((f) => f.fileName.endsWith("query-methods.ts"))!;
    const fn = sf.statements.filter((s): s is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(s),
    )[1];
    const refs = new Set<string>();
    const uses = methodUsesDepImport(
      fn,
      collectDirectImports(sf, pkg),
      new Set(),
      "arel",
      sf,
      fn,
      { checker: program.getTypeChecker(), taintedSymbols: tainted },
      refs,
    );
    expect(uses).toBe(true);
    expect(refs.has("arelColumn")).toBe(true);
  });

  it("inherits a wrapper's alias-resolved refs through taint", () => {
    const pkg = "@blazetrails/activemodel";
    const dir = writePkg({
      "helper.ts": `
        import { Attribute as ModelAttribute } from "${pkg}";
        export function isActiveModelAttribute(v: unknown) { return v instanceof ModelAttribute; }
      `,
      "consumer.ts": `
        import { isActiveModelAttribute } from "./helper.js";
        export function visit(v: unknown) { return isActiveModelAttribute(v); }
      `,
    });
    const program = programFor(dir);
    const { tainted, taintedRefs } = collectTaintedSymbols(program, dir, pkg, [], "activemodel");
    const checker = program.getTypeChecker();
    const consumerSf = program.getSourceFiles().find((sf) => sf.fileName.endsWith("consumer.ts"))!;
    const fn = consumerSf.statements.find((s): s is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(s),
    )!;
    const refs = new Set<string>();
    methodUsesDepImport(
      fn,
      collectDirectImports(consumerSf, pkg),
      new Set(),
      "activemodel",
      consumerSf,
      fn,
      { checker, taintedSymbols: tainted, taintedRefs },
      refs,
    );
    expect(refs.has("Attribute")).toBe(true);
    expect(refs.has("isActiveModelAttribute")).toBe(false);
  });

  it("propagates alias-resolved refs through a wrapper chain to a fixed point", () => {
    const pkg = "@blazetrails/activemodel";
    const dir = writePkg({
      "a.ts": `
        import { Attribute as ModelAttribute } from "${pkg}";
        export function isAttr(v: unknown) { return v instanceof ModelAttribute; }
      `,
      "b.ts": `
        import { isAttr } from "./a.js";
        export function checkAttr(v: unknown) { return isAttr(v); }
      `,
      "c.ts": `
        import { checkAttr } from "./b.js";
        export function visit(v: unknown) { return checkAttr(v); }
      `,
    });
    const program = programFor(dir);
    const { tainted, taintedRefs } = collectTaintedSymbols(program, dir, pkg, [], "activemodel");
    const checker = program.getTypeChecker();
    for (const f of ["a.ts", "b.ts", "c.ts"]) {
      const sf = program.getSourceFiles().find((s) => s.fileName.endsWith(f))!;
      const fn = sf.statements.find((s): s is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(s),
      )!;
      const sym = checker.getSymbolAtLocation(fn.name!)!;
      expect(tainted.has(sym)).toBe(true);
      expect(taintedRefs.get(sym)?.has("Attribute")).toBe(true);
    }
  });
});

describe("visitMethodDeclarations", () => {
  it("visits the methods of an object literal standing in for a Ruby `extend self` module", () => {
    const sf = makeSourceFile(`
      export const Extensions = {
        install(registry: Factory): void {},
        writeRecord(record: Base, packer: Packer): void {},
      };
      export const helper = () => 1;
    `);
    const names: string[] = [];
    visitMethodDeclarations(sf, (name) => names.push(name));
    expect(names).toEqual(["install", "writeRecord", "helper"]);
  });

  it("visits an object literal's function-valued properties and skips its data", () => {
    const sf = makeSourceFile(`
      export const Extensions = {
        install: (registry: Factory): void => {},
        readRecord: function (unpacker: Unpacker) {},
        version: 1,
        writeRecord: () => {
          throw new NotImplementedError();
        },
      };
    `);
    const names: string[] = [];
    visitMethodDeclarations(sf, (name) => names.push(name));
    expect(names).toEqual(["install", "readRecord"]);
  });

  it("does not visit a function-valued property of a literal that is not a const's initializer", () => {
    const sf = makeSourceFile(`
      registerFoo({ handler: () => {} });
      class Host {
        static table = { fn: () => {} };
      }
      export const Extensions = { nested: { deep: () => {} } };
    `);
    const names: string[] = [];
    visitMethodDeclarations(sf, (name) => names.push(name));
    expect(names).toEqual([]);
  });

  it("anchors an object literal's member on the member, so an opt-out is per member", () => {
    const sf = makeSourceFile(`
      export const Extensions = {
        // lint-deps-ignore: arel
        install(registry: Factory): void {},
        // lint-deps-ignore: arel
        writeRecord: (record: Base): void => {},
        readRecord(unpacker: Unpacker) {},
      };
    `);
    const covered: Record<string, boolean> = {};
    visitMethodDeclarations(sf, (name, node, anchor) => {
      covered[name] = methodUsesDepImport(node, new Set(["Nodes"]), new Set(), "arel", sf, anchor);
    });
    expect(covered).toEqual({ install: true, writeRecord: true, readRecord: false });
  });
});
