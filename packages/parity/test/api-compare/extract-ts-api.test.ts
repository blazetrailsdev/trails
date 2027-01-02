/**
 * Focused tests for the extractor's re-export path resolution.
 * End-to-end re-export recognition is covered transitively by
 * `parity:api` + the manifest; these pin the path-math so keys
 * stay platform-stable and the two supported patterns both
 * resolve to the same target.
 */

import { describe, it, expect, afterEach } from "vitest";
import * as ts from "typescript-5";
import * as path from "path";
import * as fs from "node:fs";
import * as os from "node:os";
import {
  loopedIncludeModules,
  resolveRelModule,
  declaringFile,
  extractClass,
  extractFileConstants,
  extractConstReceipts,
  extractFileConstantReceipts,
  extractInternalFileConstants,
  extractFileLocalHelpers,
  extractFromProgram,
  creditMixinObjectLiteralKeys,
  harvestObjectLiteralMethods,
  isRubyStringSubclass,
  packageFingerprint,
  seatDocNode,
  seatedClassExpression,
  staticClassExpressions,
  tsLiteralValue,
} from "../../lib/api-compare/extract-ts-api.js";
import { collectTsFileNames, countTsInternalNames } from "../../lib/api-compare/extra-surface.js";
import { collectPrivatesPopulation } from "../../lib/api-compare/privates-surface.js";
import {
  partitionNegatedCalls,
  significantCallsForReceivers,
} from "../../lib/api-compare/compare.js";
import { CALL_ARG_DESCRIPTOR_VOCABULARY } from "../../lib/api-compare/extractor-skew.js";
import { overlappingSubDirs, packageSrcDir } from "../../lib/api-compare/config.js";
import { COMPARED_TS_FILES, walkTsFilesSync } from "../../lib/api-compare/ts-file-walk.js";
import { EXTERNAL_DECL_FILE } from "@blazetrails/parity/types";
import type { CallSite, ClassInfo, MethodInfo, PackageInfo } from "@blazetrails/parity/types";
import { SOURCES } from "../../../../vendor/sources.js";
import { activeVersion } from "../../lib/vendored-sources.js";

const RAILS = `rails/${activeVersion(SOURCES.find((s) => s.name === "rails")!)}`;

const VIRTUAL = "virtual.ts";

function fileFunctionsOf(info: PackageInfo, file: string): MethodInfo[] {
  const fns = info.fileFunctions?.[file];
  if (fns === undefined) throw new Error(`extractor emitted no fileFunctions for ${file}`);
  return fns;
}

/** Compile an in-memory source file with no lib/resolution; return its AST + checker. */
function compile(source: string): { sourceFile: ts.SourceFile; checker: ts.TypeChecker } {
  const sourceFile = ts.createSourceFile(VIRTUAL, source, ts.ScriptTarget.Latest, true);
  const host: ts.CompilerHost = {
    getSourceFile: (name) => (name === VIRTUAL ? sourceFile : undefined),
    getDefaultLibFileName: () => "lib.d.ts",
    writeFile: () => undefined,
    getCurrentDirectory: () => "/",
    getCanonicalFileName: (n) => n,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: (name) => name === VIRTUAL,
    readFile: (name) => (name === VIRTUAL ? source : undefined),
  };
  const program = ts.createProgram([VIRTUAL], { noLib: true, noResolve: true }, host);
  return { sourceFile: program.getSourceFile(VIRTUAL)!, checker: program.getTypeChecker() };
}

function extractFromSource(source: string, className = "Foo"): ClassInfo {
  const { sourceFile, checker } = compile(source);
  let found: ClassInfo | null = null;
  ts.forEachChild(sourceFile, (node) => {
    if (ts.isClassDeclaration(node) && node.name?.text === className) {
      found = extractClass(node, checker, VIRTUAL);
    }
  });
  if (!found) throw new Error(`class ${className} not found`);
  return found;
}

describe("extractClass — a `declare` member typed `typeof fn`", () => {
  it("records the mixin function's block parameter as aliasParams", () => {
    const cls = extractFromSource(
      `function addIncludes(this: object, options: object, block: () => void): void {}
      class Foo {
        declare addIncludes: typeof addIncludes;
      }`,
    );
    const member = cls.instanceMethods.find((m) => m.name === "addIncludes")!;
    expect(member.aliasParams?.find((p) => p.name === "block")?.admitsFunction).toBe(true);
  });
});

function extractWithBase(source: string, baseFile: string): ClassInfo {
  const BASE = `/repo/packages/activerecord/${baseFile}`;
  const files: Record<string, string> = {
    [BASE]: "export declare class Base {}",
    [VIRTUAL]: `import { Base } from "${BASE.replace(/\.d\.ts$|\.ts$/, "")}";\n${source}`,
  };
  const host: ts.CompilerHost = {
    getSourceFile: (name) =>
      files[name] === undefined
        ? undefined
        : ts.createSourceFile(name, files[name], ts.ScriptTarget.Latest, true),
    getDefaultLibFileName: () => "lib.d.ts",
    writeFile: () => undefined,
    getCurrentDirectory: () => "/",
    getCanonicalFileName: (n) => n,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: (name) => files[name] !== undefined,
    readFile: (name) => files[name],
  };
  const program = ts.createProgram([VIRTUAL, BASE], { noLib: true }, host);
  const checker = program.getTypeChecker();
  let found: ClassInfo | null = null;
  ts.forEachChild(program.getSourceFile(VIRTUAL)!, (node) => {
    if (ts.isClassDeclaration(node) && node.name?.text === "Foo") {
      found = extractClass(node, checker, VIRTUAL);
    }
  });
  if (!found) throw new Error("class Foo not found");
  return found;
}

describe("extractClass — an ivar", () => {
  it("marks a private or internal `_name` data field, and no method, callable or public field", () => {
    const cls = extractFromSource(`class Foo {
      private _version: string | null = null;
      private _hook: () => void = () => {};
      private _create(): void {}
      _open = 1;
      /** @internal */
      _shut = 1;
      private plain = 1;
      private static _shared = 1;
    }`);
    const marked = [...cls.instanceMethods, ...cls.classMethods].filter((m) => m.ivar);
    expect(marked.map((m) => m.name)).toEqual(["_version", "_shut"]);
  });
});

describe("extractClass — a declared column attribute reader", () => {
  const reader = (cls: ClassInfo, name: string) =>
    cls.instanceMethods.find((m) => m.name === name)?.attributeReader;

  it("marks a record's column declares through a published base.d.ts", () => {
    const cls = extractWithBase(
      `function helper_fn(): void {}
      class Foo extends Base {
        declare queue_name: string;
        declare content_typePreviouslyChanged: () => boolean;
        declare savedChangeToContent_type: () => boolean;
        declare restoreContent_type: () => void;
        declare content_typePreviouslyWas: () => unknown;
        declare content_typeBeforeTypeCast: () => unknown;
        declare do_thing: () => void;
        declare helper_fn: typeof helper_fn;
      }`,
      "dist/base.d.ts",
    );
    expect(reader(cls, "queue_name")).toBe(true);
    expect(reader(cls, "content_typePreviouslyChanged")).toBe(true);
    expect(reader(cls, "savedChangeToContent_type")).toBe(true);
    expect(reader(cls, "restoreContent_type")).toBe(true);
    expect(reader(cls, "content_typePreviouslyWas")).toBe(true);
    expect(reader(cls, "content_typeBeforeTypeCast")).toBe(true);
    expect(reader(cls, "do_thing")).toBeUndefined();
    expect(reader(cls, "helper_fn")).toBeUndefined();
  });

  it("marks a class module's data declares and not its function declares", () => {
    const cls = extractFromSource(
      `declare const classModule: unique symbol;
      class Foo {
        static readonly [classModule] = true;
        declare batch_id: number;
        declare do_thing: () => void;
      }`,
    );
    expect(reader(cls, "batch_id")).toBe(true);
    expect(reader(cls, "do_thing")).toBeUndefined();
  });

  it("marks a class module's getter only where it reads the column it is named for", () => {
    const members = `
        declare get: (attrName: string) => unknown;
        get batch_id() { const id = this.get("batch_id"); return id ?? this.fallback(); }
        get cast_id() { return (this as unknown as Foo).get("cast_id"); }
        get cached_id() { return this.cache.get("cached_id"); }
        get other_id() { return this.get("batch_id"); }
        get do_thing() { return 1; }
        fallback() { return null; }`;
    const cls = extractFromSource(
      `declare const classModule: unique symbol;
      class Foo { static readonly [classModule] = true; ${members} }`,
    );
    expect(reader(cls, "batch_id")).toBe(true);
    expect(reader(cls, "cast_id")).toBe(true);
    expect(reader(cls, "cached_id")).toBeUndefined();
    expect(reader(cls, "other_id")).toBeUndefined();
    expect(reader(cls, "do_thing")).toBeUndefined();
    expect(reader(extractFromSource(`class Foo { ${members} }`), "batch_id")).toBeUndefined();
  });

  it("leaves a plain class's declares unmarked", () => {
    const cls = extractFromSource(`class Foo { declare batch_id: number; }`);
    expect(reader(cls, "batch_id")).toBeUndefined();
  });
});

describe("extractClass — a splat whose last element is a block", () => {
  it("credits a rest typed as a tuple ending in a function, and not a bare rest", () => {
    const cls = extractFromSource(
      `class Foo {
        call(...args: unknown[] | [...unknown[], () => void]): void {}
        each(...args: unknown[]): void {}
      }`,
    );
    const params = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.params;
    expect(params("call")[0].admitsFunction).toBe(true);
    expect(params("each")[0].admitsFunction).toBeUndefined();
  });
});

describe("extractClass — a `declare` member typed by a function type", () => {
  it("records the declared method's parameters as aliasParams, through a named call signature too", () => {
    const cls = extractFromSource(
      `interface Define { (info: object, block: () => void): void }
      class Foo {
        declare transaction: (block: () => void) => void;
        declare static define: Define;
      }`,
    );
    const transaction = cls.instanceMethods.find((m) => m.name === "transaction")!;
    expect(transaction.aliasParams?.map((p) => p.name)).toEqual(["block"]);
    const define = cls.classMethods.find((m) => m.name === "define")!;
    expect(define.aliasParams?.find((p) => p.name === "block")?.admitsFunction).toBe(true);
  });

  it("leaves a stored field holding a callable parameterless, as an attr_reader is", () => {
    const cls = extractFromSource(
      `class Foo {
        resolver!: (request: object) => string;
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "resolver")!.aliasParams).toBeUndefined();
  });
});

function objectLiteralMethods(source: string): MethodInfo[] {
  const { sourceFile, checker } = compile(source);
  let out: MethodInfo[] = [];
  ts.forEachChild(sourceFile, (node) => {
    if (!ts.isVariableStatement(node)) return;
    for (const decl of node.declarationList.declarations) {
      if (decl.initializer && ts.isObjectLiteralExpression(decl.initializer)) {
        out = harvestObjectLiteralMethods(decl.initializer, checker, VIRTUAL);
      }
    }
  });
  return out;
}

describe("loopedIncludeModules", () => {
  function includeModArgs(source: string): string[][] {
    const { sourceFile, checker } = compile(source);
    const out: string[][] = [];
    const walk = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "include"
      ) {
        const modArg = node.arguments[1];
        out.push((loopedIncludeModules(modArg, checker) ?? [modArg]).map((e) => e.getText()));
      }
      ts.forEachChild(node, walk);
    };
    walk(sourceFile);
    return out;
  }

  it("unrolls an include looped over a static array of modules", () => {
    expect(
      includeModArgs(`
        declare function include(klass: unknown, mod: unknown): void;
        declare const UrlFor: object, Renderers: { All: object };
        class API {
          static MODULES: object[] = [UrlFor, Renderers.All];
        }
        for (const mod of API.MODULES) {
          include(API, mod);
        }
      `),
    ).toEqual([["UrlFor", "Renderers.All"]]);
  });

  it("leaves a direct include and a loop over a non-literal alone", () => {
    expect(
      includeModArgs(`
        declare function include(klass: unknown, mod: unknown): void;
        declare const UrlFor: object, modules: object[];
        class API {}
        include(API, UrlFor);
        for (const mod of modules) include(API, mod);
      `),
    ).toEqual([["UrlFor"], ["mod"]]);
  });
});

describe("harvestObjectLiteralMethods", () => {
  it("marks a generator method, whose yield stands in for a block", () => {
    const methods = objectLiteralMethods(
      `export const Helpers = {
        *walkUp(abspath: string): Generator<string> { yield abspath; },
        isHidden(basename: string): boolean { return false; },
      };`,
    );
    expect(methods.map((m) => [m.name, m.generator === true])).toEqual([
      ["walkUp", true],
      ["isHidden", false],
    ]);
  });

  it("reads a method whose name is a string literal", () => {
    const methods = objectLiteralMethods(
      `export const ClassMethods = {
        strictArgsPosition(): unknown { return null; },
        "strictArgsPosition?"(config: object): boolean { return false; },
      };`,
    );
    expect(methods.map((m) => [m.name, m.params.length])).toEqual([
      ["strictArgsPosition", 0],
      ["strictArgsPosition?", 1],
    ]);
  });

  it("reads an unset slot beside a method as an attr_accessor", () => {
    const methods = objectLiteralMethods(
      `export const Behavior = {
        controller: undefined as object | undefined,
        rendered: null as string | null,
        render(): void {},
      };`,
    );
    expect(methods.map((m) => m.name)).toEqual(["controller", "rendered", "render"]);
  });

  it("reads a data property's default beside a method as an attr_accessor", () => {
    const methods = objectLiteralMethods(
      `export const FlashResponder = {
        flashKeys: ["notice", "alert"] as string[],
        namespaceLookup: false as boolean,
        label: "x",
        toHtml(): void {},
      };`,
    );
    expect(methods.map((m) => m.name)).toEqual(["flashKeys", "namespaceLookup", "toHtml"]);
  });

  it("reads a holder of unset slots alone as no module", () => {
    expect(objectLiteralMethods(`export const _allocation = { klass: null };`)).toEqual([]);
  });

  it("reads @internal off the declaration a mixin entry references", () => {
    const methods = objectLiteralMethods(
      `/** @internal */
      function hidden(a: number): void {}
      function shown(a: number): void {}
      const NS = { aliased: hidden };
      export const Reg = {
        hidden,
        shown,
        viaProperty: hidden,
        viaNamespace: NS.aliased,
        /** @internal */
        inline(a: number): void {},
      };`,
    );
    const byName = Object.fromEntries(methods.map((m) => [m.name, m.internal === true]));
    expect(byName).toEqual({
      hidden: true,
      shown: false,
      viaProperty: true,
      viaNamespace: true,
      inline: true,
    });
  });

  it("carries a skeleton for a bodied method and function-valued property, and none for a reference", () => {
    const methods = objectLiteralMethods(
      `function ref(a: number[]): void {}
      export const ClassMethods = {
        method(a: number[]): void {
          for (const x of a) if (x) throw new Error("x");
        },
        fn: function (a: number[]): void {
          for (const x of a) void x;
        },
        ref,
      };`,
    );
    const byName = Object.fromEntries(methods.map((m) => [m.name, m.skeleton]));
    expect(byName.method).toEqual(expect.arrayContaining(["loop", "if", "throw:Error"]));
    expect(byName.fn).toContain("loop");
    expect(byName.ref).toBeUndefined();
  });

  it("clears internal where a receipt rides along, through the symbol too (RFC 0121)", () => {
    const methods = objectLiteralMethods(
      `/**
       * @internal
       * @noRailsEquivalent PERMANENT
       */
      function receipted(a: number): void {}
      /** @internal */
      function hidden(a: number): void {}
      export const Reg = {
        receipted,
        hidden,
        viaProperty: receipted,
        /**
         * @internal
         * @noRailsEquivalent PERMANENT
         */
        receiptOnProperty: hidden,
        /**
         * @internal
         * @noRailsEquivalent PERMANENT
         */
        inline(a: number): void {},
      };`,
    );
    const byName = Object.fromEntries(methods.map((m) => [m.name, m.internal === true]));
    expect(byName).toEqual({
      receipted: false,
      hidden: true,
      viaProperty: false,
      receiptOnProperty: false,
      inline: false,
    });
    for (const name of ["receipted", "viaProperty", "receiptOnProperty", "inline"]) {
      expect(methods.find((m) => m.name === name)!.noRailsEquivalent).toBe("PERMANENT");
    }
  });

  it("captures get/set accessors as the Rails-named reader and writer pair", () => {
    const methods = objectLiteralMethods(
      `let backing: boolean | null = null;
      export const ActiveRecord = {
        get maintainTestSchema(): boolean | null {
          return backing;
        },
        set maintainTestSchema(value: boolean | null) {
          backing = value;
        },
      };`,
    );
    expect(methods.map((m) => [m.name, m.params.length])).toEqual([
      ["maintainTestSchema", 0],
      ["maintainTestSchema", 1],
    ]);
  });

  it("records an empty body for a set accessor that calls nothing", () => {
    const methods = objectLiteralMethods(
      `let backing = 0;
      export const Reg = {
        set size(value: number) {
          backing = value;
        },
        set capped(value: number) {
          if (value > 0) backing = value;
        },
      };`,
    );
    expect(methods.map((m) => [m.name, m.calls, m.skeleton])).toEqual([
      ["size", [], []],
      ["capped", [], ["if"]],
    ]);
  });

  it("captures params for inline method and function-property forms", () => {
    const methods = objectLiteralMethods(
      `export const Reg = {
        registerTemplateHandler(...extensionsAndHandler: unknown[]): void {},
        build: (a: number, b = 1) => {},
        noop,
      };`,
    );
    const byName = Object.fromEntries(methods.map((m) => [m.name, m.params]));
    // Rest param must survive — the bug recorded these as 0-arg, which let
    // Ruby's `register_template_handler(*extensions, handler)` falsely match.
    expect(byName["registerTemplateHandler"]).toEqual([
      { name: "extensionsAndHandler", kind: "rest", type: "unknown[]" },
    ]);
    expect(byName["build"]).toEqual([
      { name: "a", kind: "required", type: "number" },
      { name: "b", kind: "optional", default: "...", literal: { kind: "int", value: "1" } },
    ]);
    // Shorthand reference to an undeclared name: params stay unknown.
    expect(byName["noop"]).toEqual([]);
  });

  it("resolves an overloaded alias target to its widest signature", () => {
    const methods = objectLiteralMethods(
      `function find(id: number): void;
      function find(id: number, options: object): void;
      function find(id: number, options?: object): void {}
      export const ClassMethods = { find };`,
    );
    expect(methods.find((m) => m.name === "find")!.params).toEqual([
      { name: "id", kind: "required", type: "number" },
      { name: "options", kind: "required", type: "object" },
    ]);
  });

  it("resolves alias bindings to the target function's params", () => {
    const methods = objectLiteralMethods(
      `function isReadonlyAttribute(this: unknown, attribute: string): boolean { return true; }
      export const ClassMethods = {
        isReadonlyAttribute,
        readonlyAttribute: isReadonlyAttribute,
      };`,
    );
    const byName = Object.fromEntries(methods.map((m) => [m.name, m.params]));
    const expected = [
      { name: "this", kind: "required", type: "unknown" },
      { name: "attribute", kind: "required", type: "string" },
    ];
    // Both the shorthand and the renamed alias must carry the real 1-1 arity
    // (post `this`-strip) into the candidate pool, not an empty list.
    expect(byName["isReadonlyAttribute"]).toEqual(expected);
    expect(byName["readonlyAttribute"]).toEqual(expected);
  });
});

describe("body call capture", () => {
  it("records the call-set of a method body, sorted and de-duplicated", () => {
    const cls = extractFromSource(
      `class Foo {
        save() {
          this.runCallbacks("save");
          this.runCallbacks("commit");
          helper();
          obj.nested.touch();
          return 1 + 2;
        }
      }`,
    );
    const save = cls.instanceMethods.find((m) => m.name === "save")!;
    // PropertyAccess callee → final identifier; bare call → identifier;
    // sorted + de-duped (runCallbacks appears twice, recorded once). The
    // intermediate read `obj.nested` in `obj.nested.touch()` is credited as
    // `nested` — a non-callee property read mirrors a Ruby method send.
    expect(save.calls).toEqual([
      ".nested",
      ".touch",
      "@invoked:helper",
      "@invoked:runCallbacks",
      "@invoked:touch",
      "helper",
      "nested",
      "runCallbacks",
      "touch",
    ]);
  });

  it("marks each callee a body invokes, through a cast or a non-null assertion, and no property read", () => {
    const cls = extractFromSource(
      `class Foo {
        keyMatcher(options) {
          const ns = options.namespace;
          return [ns(), (this.sameSite as () => string)(), this.tempfile!()];
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "keyMatcher")!;
    expect(m.calls).toEqual([
      ".namespace",
      "@invoked:ns",
      "@invoked:sameSite",
      "@invoked:tempfile",
      "namespace",
      "ns",
      "sameSite",
      "tempfile",
    ]);
  });

  it("records the call-set of a get accessor body, as it does for a method", () => {
    // A Rails method trails ports as a getter (`query_cache` →
    // `get queryCache()`) is a ported body like any other; without a `calls`
    // set the call gate sees an empty population and can never flag a
    // dropped call in it.
    const cls = extractFromSource(
      `class Foo {
        get queryCache() {
          return this.computeIfAbsent(this.executionContextId());
        }
        set queryCache(value) {
          this.store(value);
        }
      }`,
    );
    const reader = cls.instanceMethods.find((m) => m.name === "queryCache" && !m.writer)!;
    expect(reader.calls).toEqual([
      "@invoked:computeIfAbsent",
      "@invoked:executionContextId",
      "computeIfAbsent",
      "executionContextId",
    ]);
    expect(reader.callSeq).toEqual(["executionContextId", "computeIfAbsent"]);
    expect(reader.skeleton).toBeDefined();

    const writer = cls.instanceMethods.find((m) => m.name === "queryCache" && m.writer)!;
    expect(writer.calls).toEqual(["@invoked:store", "store"]);
    expect(writer.callSeq).toEqual(["store"]);
  });

  it("leaves an index read off another object out of the order stream only", () => {
    const cls = extractFromSource(
      `class Foo {
        resource() {
          this.build(this._scope.get("shallow"));
          this.get(":new");
        }
        show() {
          this.build(this.headers.get("x"));
          this.get(":new");
        }
      }`,
    );
    const resource = cls.instanceMethods.find((m) => m.name === "resource")!;
    expect(resource.calls).toContain("get");
    expect(resource.callSeq).toEqual(["_scope", "build", "get"]);
    const show = cls.instanceMethods.find((m) => m.name === "show")!;
    expect(show.callSeq).toEqual(["headers", "get", "build"]);
  });

  it("also records the same calls in source order, for the order-only comparison", () => {
    const cls = extractFromSource(
      `class Foo {
        create() {
          this.build();
          this.save();
        }
      }`,
    );
    const create = cls.instanceMethods.find((m) => m.name === "create")!;
    // `calls` is sorted, so `["build", "save"]` there says nothing about order;
    // `callSeq` is what a reordered port shows up in (RFC 0084).
    expect(create.calls).toEqual(["@invoked:build", "@invoked:save", "build", "save"]);
    expect(create.callSeq).toEqual(["build", "save"]);

    const reordered = extractFromSource(
      `class Foo {
        create() {
          this.save();
          this.build();
        }
      }`,
    );
    const swapped = reordered.instanceMethods.find((m) => m.name === "create")!;
    expect(swapped.calls).toEqual(["@invoked:build", "@invoked:save", "build", "save"]);
    expect(swapped.callSeq).toEqual(["save", "build"]);
  });

  it("records a nested argument before the call it is passed to", () => {
    // Ruby's EVALUATION order (collection_association.rb:121 records
    // build_record before add_to_target), which extract-ruby-api.rb now
    // mirrors: recording it makes the sequence invariant to the hoist an
    // `await` forces, so both spellings below read the same.
    const nested = extractFromSource(
      `class Foo {
        build(attributes) {
          this.addToTarget(this.buildRecord(attributes), true);
        }
      }`,
    );
    expect(nested.instanceMethods.find((m) => m.name === "build")!.callSeq).toEqual([
      "buildRecord",
      "addToTarget",
    ]);

    const hoisted = extractFromSource(
      `class Foo {
        async build(attributes) {
          const record = await this.buildRecord(attributes);
          this.addToTarget(record, true);
        }
      }`,
    );
    expect(hoisted.instanceMethods.find((m) => m.name === "build")!.callSeq).toEqual([
      "buildRecord",
      "addToTarget",
    ]);
  });

  it("defers a callback passed to `new` past the construction", () => {
    // Ruby walks the block of `BodyProxy.new(body) { log(...) }` AFTER the
    // `new` it hangs off (rack/common_logger.rb:44), the same as any send's
    // block, so the constructor's callback argument must not lead.
    const constructed = extractFromSource(
      `class Foo {
        call(body) {
          return new BodyProxy(this.wrap(body), () => {
            this.log();
          });
        }
      }`,
    );
    expect(constructed.instanceMethods.find((m) => m.name === "call")!.callSeq).toEqual([
      "wrap",
      "constructor",
      "log",
    ]);
  });

  it("defers a `block(...)`-branded callback the way it defers a bare one", () => {
    // `Hash#fetch`'s block arm has to be handed the ruby-compat `block(...)`
    // brand, so the callback reaches the call wrapped in one more
    // CallExpression. Ruby walks a `do … end` AFTER the send it hangs off
    // (calculations.rb:617-621 records `fetch` before
    // `lookup_cast_type_from_join_dependencies`), so the brand must not push
    // the body ahead of the call the way a value argument would.
    const branded = extractFromSource(
      `import { block, fetch } from "@blazetrails/ruby-compat";
      class Foo {
        castType(name) {
          return fetch(this.attributeTypes(), name, block(() => this.lookupFromJoins(name)));
        }
      }`,
    );
    expect(branded.instanceMethods.find((m) => m.name === "castType")!.callSeq).toEqual([
      "attributeTypes",
      "fetch",
      "block",
      "lookupFromJoins",
    ]);

    // The brand is resolved through the file's imports, so a same-named local
    // helper stays an ordinary value argument — evaluated, and recorded, first.
    const impostor = extractFromSource(
      `class Foo {
        castType(name) {
          return fetch(this.attributeTypes(), name, block(() => this.lookupFromJoins(name)));
        }
      }`,
    );
    expect(impostor.instanceMethods.find((m) => m.name === "castType")!.callSeq).toEqual([
      "attributeTypes",
      "block",
      "lookupFromJoins",
      "fetch",
    ]);

    const bare = extractFromSource(
      `class Foo {
        castType(name) {
          return fetch(this.attributeTypes(), name, () => this.lookupFromJoins(name));
        }
      }`,
    );
    expect(bare.instanceMethods.find((m) => m.name === "castType")!.callSeq).toEqual([
      "attributeTypes",
      "fetch",
      "lookupFromJoins",
    ]);
  });

  it("records `constructor` for an instantiation but not for a class reference", () => {
    // Shape from persistence.rb:949-955: `self.class.primary_key` first,
    // `RecordNotDestroyed.new` last. The instantiation is the operand of a
    // `throw`, which Rails spells either `raise Foo, msg` (no `new` at all) or
    // `raise Foo.new(msg)` — an ambiguous position both extractors drop from
    // the ORDER stream, keeping it in the call SET.
    const cls = extractFromSource(
      `class Foo {
        raiseNotDestroyed() {
          const key = this.constructor.primaryKey;
          throw new RecordNotDestroyed(\`\${this.constructor.name} \${key}\`, this);
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "raiseNotDestroyed")!;
    expect(m.callSeq).toEqual(["primaryKey", "name"]);
    expect(m.calls).toContain("constructor");
    expect(m.calls).not.toContain("class");
  });

  it("keeps a non-thrown instantiation's position in the sequence", () => {
    // Only the `throw` operand is ambiguous: a plain `new` has one spelling in
    // Ruby (`Foo.new`) and one position.
    const cls = extractFromSource(
      `class Foo {
        build() {
          const scope = this.scope();
          return new Preloader(scope);
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "build")!;
    expect(m.callSeq).toEqual(["scope", "constructor"]);
  });

  it("credits a static `Foo.new(...)` as Ruby's `Foo.new` at its own position", () => {
    const cls = extractFromSource(
      `class Foo {
        process(path) {
          const session = RackTestSession.new(this.mockSession);
          return this.buildFullUri(path, session);
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "process")!;
    expect(m.callSeq).toEqual(["mockSession", "new", "constructor", "buildFullUri"]);
    expect(m.calls).toContain("constructor");
  });

  it("credits rbClassNewInstance(klass, ...) as Ruby's klass.new", () => {
    const cls = extractFromSource(
      `class Foo {
        build(klass) {
          return rbClassNewInstance(klass, this.settings);
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "build")!;
    expect(m.calls).toContain("constructor");
  });

  it("credits `new` off any receiver, as the Ruby extractor records `x.new`", () => {
    const cls = extractFromSource(
      `class Foo {
        build() {
          return { new: () => 1 }.new();
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "build")!;
    expect(m.calls).toContain("constructor");
  });

  it("does not give a respond_to?-guard read the guarded call's position (logger.rb:23-24)", () => {
    const cls = extractFromSource(
      `class Foo {
        call(env) {
          const request = new Request(env);
          return this.logger.pushTags
            ? this.logger.pushTags(...this.computeTags(request)).length
            : 0;
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "call")!;
    expect(m.callSeq).toEqual(["constructor", "logger", "computeTags", "pushTags", "length"]);
    expect(m.calls).toContain("pushTags");
  });

  it("gives an options-hash key read no position (raabro.rb parse's opts[:all])", () => {
    const info = extractFromFiles("/p", {
      "a.ts": `interface ParseOptions { all?: boolean }
      export class A {
        parse(input: string, opts: ParseOptions = {}) {
          return opts.all === false ? this.run(new Input(input)) : this.all(input);
        }
      }`,
    });
    const m = info.classes["a.ts:A"].instanceMethods.find((x) => x.name === "parse")!;
    expect(m.callSeq).toEqual(["constructor", "run", "all"]);
    expect(m.calls).toContain("all");
  });

  it("keeps a guard read's position when the body never calls that name", () => {
    const cls = extractFromSource(
      `class Foo {
        call() {
          if (this.logger.pushTags) return this.fallback();
          return 0;
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "call")!;
    expect(m.callSeq).toEqual(["logger", "pushTags", "fallback"]);
  });

  it("keeps a guard read's position when the guarded call has another receiver (schema_definitions.rb:238-240)", () => {
    const cls = extractFromSource(
      `class Foo {
        addTo(table) {
          if (this.index) {
            table.index(this.columnNames(), this.indexOptions(table.name));
          }
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "addTo")!;
    expect(m.callSeq).toEqual(["index", "columnNames", "name", "indexOptions"]);
  });

  it("records a callback argument after the call it is passed to, as Ruby records a block", () => {
    const cls = extractFromSource(
      `class Foo {
        blockBody(xs) {
          xs.forEach((x) => this.save(x));
        }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "blockBody")!.callSeq).toEqual([
      "forEach",
      "save",
    ]);
  });

  it("also records callSeq for an object-literal member and an arrow-function export", () => {
    // The two populations RFC 0084's order-only check was silently skipping:
    // `export const X = { method() {...} }` (arel's visitor tables, the
    // module-function namespaces) and `export const f = (...) => {...}`.
    const [member] = objectLiteralMethods(
      `export const ClassMethods = {
        create() {
          this.save();
          this.build();
        },
      };`,
    );
    expect(member.calls).toEqual(["@invoked:build", "@invoked:save", "build", "save"]);
    expect(member.callSeq).toEqual(["save", "build"]);

    const info = extractFromFiles("/p", {
      "quoting.ts": `
        export const quote = (value: unknown): string => {
          typeCast(value);
          quoteString(value);
          return "";
        };
      `,
    });
    const quote = fileFunctionsOf(info, "quoting.ts").find((f) => f.name === "quote")!;
    expect(quote.calls).toEqual([
      "@invoked:quoteString",
      "@invoked:typeCast",
      "quoteString",
      "typeCast",
    ]);
    expect(quote.callSeq).toEqual(["typeCast", "quoteString"]);
  });

  it("records as shapeTokens what the skeleton and the argument descriptors both erase", () => {
    const info = extractFromFiles("/p", {
      "quoting.ts": [
        "export function a() { return Promise.resolve(); }",
        "export function b(ary: unknown[]) { return ary[0]; }",
        "export function c(x: boolean, y: boolean, n: number) { return x && !y ? n++ : n; }",
        "export function d(m: Map<object, unknown>, k: object) { m.set(k, class {}); }",
        "export function e(v: string) { throw new ArgumentError(`bad ${v} value`); }",
        "export function f(m: Map<string, number>, k: string) { return m.get(k); }",
        "export function g(ary: unknown[]) { return ary[1]; }",
        'export function h(o: Record<string, unknown>, k: string) { return [o["k"], o[k]]; }',
        "export function i(s: string) { return [...s].length; }",
        'export function j(o: unknown) { return typeof o === "object"; }',
      ].join("\n"),
    });
    const tokensOf = (n: string) =>
      fileFunctionsOf(info, "quoting.ts").find((fn) => fn.name === n)!.shapeTokens;
    expect(tokensOf("a")).toEqual(["recv:Promise"]);
    expect(tokensOf("b")).toEqual(["[num:0]"]);
    expect(tokensOf("c")).toEqual(["?:", "op:!", "op:++"]);
    expect(tokensOf("d")).toEqual(["class"]);
    expect(tokensOf("e")).toEqual(["tpl:bad ${} value"]);
    expect(tokensOf("f")).toBeUndefined();
    expect(tokensOf("g")).toEqual(["[num:1]"]);
    expect(tokensOf("h")).toEqual(["[str:k]", "[]"]);
    expect(tokensOf("i")).toEqual(["..."]);
    expect(tokensOf("j")).toEqual(["op:typeof"]);
  });

  it("records the string message of a thrown construction, which callArgs drops", () => {
    const info = extractFromFiles("/p", {
      "quoting.ts": [
        'export function a() { throw new ArgumentError("bad value"); }',
        "export function b() { throw new ArgumentError(`wrong value`); }",
        'export function c() { return new ArgumentError("bad value"); }',
      ].join("\n"),
    });
    const fn = (n: string) => fileFunctionsOf(info, "quoting.ts").find((f) => f.name === n)!;
    expect(fn("a").callArgs).toBeUndefined();
    expect(fn("a").shapeTokens).toEqual(["msg:bad value"]);
    expect(fn("b").shapeTokens).toEqual(["msg:wrong value"]);
    expect(fn("c").shapeTokens).toBeUndefined();
  });

  it("records shapeTokens on class members and walks a callback as the skeleton does", () => {
    const info = extractFromFiles("/p", {
      "quoting.ts": [
        "export class Quoting {",
        "  constructor(ary: unknown[]) { this.head = ary[0]; }",
        "  head: unknown;",
        "  get first() { return Promise.resolve(); }",
        "  set first(v: unknown) { this.head = !v; }",
        "  static build(n: number) { return n ? 1 : 2; }",
        "  each(xs: boolean[]) { return xs.map((x) => !x); }",
        "}",
      ].join("\n"),
    });
    const cls = info.classes["quoting.ts:Quoting"];
    const tokensOf = (n: string) =>
      [...cls.instanceMethods, ...cls.classMethods]
        .filter((m) => m.name === n)
        .map((m) => m.shapeTokens);
    expect(tokensOf("constructor")).toEqual([["[num:0]"]]);
    expect(tokensOf("first")).toContainEqual(["recv:Promise"]);
    expect(tokensOf("first=").concat(tokensOf("first"))).toContainEqual(["op:!"]);
    expect(tokensOf("build")).toEqual([["?:"]]);
    expect(tokensOf("each")).toEqual([["op:!"]]);
    expect(cls.instanceMethods.find((m) => m.name === "each")!.skeleton).toContain("ref:map");
  });

  it("credits an expression-bodied arrow's outermost call", () => {
    // The body IS the CallExpression, so a walk that starts at the body's
    // CHILDREN never sees `where` — Ruby's walk_for_calls is handed the whole
    // body node and credits the equivalent one-expression body (RFC 0084).
    const info = extractFromFiles("/p", {
      "quoting.ts": `export const f = (x: unknown) => where(x);`,
    });
    const f = fileFunctionsOf(info, "quoting.ts").find((fn) => fn.name === "f")!;
    expect(f.calls).toEqual(["@invoked:where", "where"]);
    expect(f.callSeq).toEqual(["where"]);
    expect(f.skeleton).toEqual(["ref:where"]);
  });

  it("records a non-exported helper's skeleton as localSkeleton", () => {
    const info = extractFromFiles("/p", {
      "has-many-through-association.ts": `function markOccurrence(x: number) {
          if (x <= 0) return false;
          return true;
        }
        export function multisetDifference(x: number) {
          return markOccurrence(x);
        }`,
    });
    const helper = fileFunctionsOf(info, "has-many-through-association.ts").find(
      (fn) => fn.name === "markOccurrence",
    )!;
    expect(helper.localSkeleton).toEqual(["if"]);
    expect(helper.skeleton).toBeUndefined();
  });

  it("marks a computed-member assignment, not a computed-member read", () => {
    const cls = extractFromSource(
      `class Foo {
        updateAttribute(name: string, value: unknown) {
          (this as any)[name] = value;
        }
        read(name: string) {
          return (this as any)[name];
        }
      }`,
    );
    const skeletonOf = (n: string) => cls.instanceMethods.find((m) => m.name === n)!.skeleton;
    expect(skeletonOf("updateAttribute")).toContain("assign:computed");
    expect(skeletonOf("read")).toEqual(["ref:get"]);
  });

  it("emits an ordered control + call skeleton, with duplicates, alongside calls", () => {
    const cls = extractFromSource(
      `class Foo {
        create(xs: string[]) {
          if (this.dirty) throw new Boom();
          for (const x of xs) this.save(x);
          try {
            this.save(xs[0]);
          } catch {
            this.rollback();
          }
        }
      }`,
    );
    const create = cls.instanceMethods.find((m) => m.name === "create")!;
    expect(create.callSeq).toEqual(["dirty", "save", "rollback"]);
    expect(create.skeleton).toEqual([
      "if",
      "ref:dirty",
      "throw:Boom",
      "new:Boom",
      "loop",
      "ref:save",
      "try",
      "ref:save",
      "ref:get",
      "rescue",
      "ref:rollback",
    ]);
  });

  it("emits one if per case clause of a switch, and none for the default", () => {
    const cls = extractFromSource(
      `class Foo {
        lock(kind: string) {
          switch (kind) {
            case "a": return this.a();
            case "b": return this.b();
            case "c": return this.c();
            default: return this.z();
          }
        }
      }`,
    );
    const lock = cls.instanceMethods.find((m) => m.name === "lock")!;
    expect(lock.skeleton).toEqual(["if", "ref:a", "if", "ref:b", "if", "ref:c", "ref:z"]);
  });

  it("reads an if/else if chain port of the same case as the same arm count", () => {
    const cls = extractFromSource(
      `class Foo {
        lock(kind: string) {
          if (kind === "a") return this.a();
          else if (kind === "b") return this.b();
          else if (kind === "c") return this.c();
          return this.z();
        }
      }`,
    );
    const lock = cls.instanceMethods.find((m) => m.name === "lock")!;
    expect(lock.skeleton!.filter((t) => t === "if")).toEqual(["if", "if", "if"]);
  });

  it("reads all three lowerings of one multi-value when as one arm", () => {
    const cls = extractFromSource(
      `class Foo {
        fallthrough(size: string | undefined) {
          switch (size) {
            case undefined:
            case "tiny":
            case "medium":
            case "long":
              return this.sized(size);
          }
          throw new ArgumentError("bad");
        }
        chained(size: string | undefined) {
          if (size === undefined || size === "tiny" || size === "medium" || size === "long") {
            return this.sized(size);
          }
          throw new ArgumentError("bad");
        }
        listed(size: string | undefined) {
          if (size === undefined || ["tiny", "medium", "long"].includes(size)) {
            return this.sized(size);
          }
          throw new ArgumentError("bad");
        }
      }`,
    );
    const arms = (name: string) =>
      cls.instanceMethods
        .find((m) => m.name === name)!
        .skeleton!.filter((t) => t === "if" || t.startsWith("throw"));
    expect(arms("fallthrough")).toEqual(["if", "throw:ArgumentError"]);
    expect(arms("chained")).toEqual(["if", "throw:ArgumentError"]);
    expect(arms("listed")).toEqual(["if", "throw:ArgumentError"]);
  });

  it("emits no arm for an optional positional rebound onto the keywords", () => {
    const cls = extractFromSource(
      `class Foo {
        build(name: string, scope: object | null, options: object = {}) {
          if (typeof scope === "object" && scope !== null) {
            options = scope;
            scope = null;
          }
          return this.create(name, scope, options);
        }
        sum(initial: number | Function = 0, block?: Function) {
          if (typeof initial === "function") {
            block = initial;
            initial = 0;
          }
          return this.calculate(initial, block);
        }
        clearedToAnotherValue(initial: number | Function = 0, block?: Function) {
          if (typeof initial === "function") {
            block = initial;
            initial = 1;
          }
        }
        afterSideEffect(name: string, scope: object | null, options: object = {}) {
          this.log(name);
          if (typeof scope === "object") {
            options = scope;
          }
        }
        notABinding(name: string, scope: object | null, options: object = {}) {
          if (typeof scope === "object") {
            options = this.merge(scope);
          }
        }
        otherTest(flag: boolean, scope: object | null, options: object = {}) {
          if (flag) {
            options = scope;
          }
        }
        notFromAParameter(scope: object | null, options: object = {}) {
          if (scope) {
            options = defaults;
          }
        }
        backwards(scope: object | null, options: object = {}) {
          if (options) {
            scope = options;
          }
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("build")).toEqual(["ref:create"]);
    expect(skeleton("sum")).toEqual(["ref:calculate"]);
    expect(skeleton("clearedToAnotherValue")).toEqual(["if"]);
    expect(skeleton("afterSideEffect")).toEqual(["ref:log", "if"]);
    expect(skeleton("notABinding")).toEqual(["if", "ref:merge"]);
    expect(skeleton("otherTest")).toEqual(["if"]);
    expect(skeleton("notFromAParameter")).toEqual(["if"]);
    expect(skeleton("backwards")).toEqual(["if"]);
  });

  it("emits no arm for a leading guard that moves an options hash or block out of a positional parameter", () => {
    const cls = extractFromSource(
      `class Foo {
        removeIndex(t: string, columnName: unknown = null, options: object = {}) {
          if (!(typeof columnName === "string" || Array.isArray(columnName))) {
            options = { ...(columnName as object), ...options };
            columnName = null;
          }
          return this.run(t, columnName, options);
        }
        removeForeignKey(t: string, toTable?: string | { toTable?: string }, options: { toTable?: string } = {}) {
          if (typeof toTable === "object" && toTable !== null) {
            options = toTable;
            toTable = options.toTable;
          }
          return this.run(t, toTable, options);
        }
        block(unit: unknown, block?: () => void) {
          if (typeof unit === "function") block = unit as () => void;
          return this.run(unit, block)
        }
        absent(unit: unknown, block?: () => void) {
          if (block === undefined && typeof unit === "function") block = unit as () => void;
          return this.run(unit, block)
        }
        loose(t: string, toTable: unknown = 0, options: object = {}) {
          if (toTable != null && typeof toTable === "object") {
            options = toTable;
            toTable = 0;
          }
          return this.run(t, toTable, options);
        }
        otherProperty(t: string, toTable: unknown, options: { name?: string } = {}) {
          if (typeof toTable === "object") {
            options = toTable as object;
            toTable = options.name;
          }
          return this.run(t, toTable, options);
        }
        splatLast(toTable: unknown, options: object = {}, ...rest: unknown[]) {
          if (typeof toTable === "object") options = toTable as object;
          return this.run(toTable, options, rest);
        }
        destructuredLast(toTable: unknown, options: object = {}, { force }: { force?: boolean } = {}) {
          if (typeof toTable === "object") options = toTable as object;
          return this.run(toTable, options, force);
        }
        notLeading(t: string, toTable: unknown, options: object = {}) {
          this.log(t);
          if (typeof toTable === "object") options = toTable as object;
          return options;
        }
        notAKindTest(t: string, toTable: unknown, options: object = {}) {
          if (this.supports(toTable)) options = toTable as object;
          return options;
        }
        kindOfALocal(t: string, toTable: unknown, options: object = {}) {
          if (typeof other === "object") options = toTable as object;
          return options;
        }
        coerce(error: unknown, options: object = {}) {
          if (typeof error === "string") error = new RuntimeError(error);
          return this.report(error, options);
        }
        coerceLast(queryArray: string[], queryParams: unknown) {
          if (typeof queryParams === "string") queryParams = this.parse(queryParams);
          queryArray.push(this.build(queryParams));
        }
      }`,
    );
    const arms = (name: string) =>
      cls.instanceMethods.find((m) => m.name === name)!.skeleton!.filter((t) => !t.includes(":"));
    expect(arms("removeIndex")).toEqual([]);
    expect(arms("removeForeignKey")).toEqual([]);
    expect(arms("block")).toEqual([]);
    expect(arms("absent")).toEqual([]);
    expect(arms("loose")).toEqual([]);
    for (const kept of [
      "otherProperty",
      "splatLast",
      "destructuredLast",
      "notLeading",
      "notAKindTest",
      "kindOfALocal",
      "coerce",
      "coerceLast",
    ]) {
      expect(arms(kept)).toEqual(["if"]);
    }
  });

  it("reads the keywords popped off a splat as a parameter binding, not as an arm", () => {
    const cls = extractFromSource(
      `class Foo {
        prefix(...prefixes: unknown[]) {
          const last = prefixes[prefixes.length - 1];
          const { parameters = null } = typeof last === "object" ? (prefixes.pop() as object) : {};
          return this.run(prefixes, parameters);
        }
        nullSafe(...prefixes: unknown[]) {
          const last = prefixes[prefixes.length - 1];
          const kwargs = typeof last === "object" && last !== null ? prefixes.pop() : {};
          return this.run(prefixes, kwargs);
        }
        otherNull(...prefixes: unknown[]) {
          const last = prefixes[prefixes.length - 1];
          return typeof last === "object" && prefixes !== null ? prefixes.pop() : {};
        }
        inline(...prefixes: unknown[]) {
          const kwargs = typeof prefixes[prefixes.length - 1] === "object" ? prefixes.pop() : {};
          return this.run(prefixes, kwargs);
        }
        notASplat(prefixes: unknown[]) {
          const last = prefixes[prefixes.length - 1];
          return typeof last === "object" ? prefixes.pop() : {};
        }
        notTheLast(...prefixes: unknown[]) {
          const first = prefixes[0];
          return typeof first === "object" ? prefixes.pop() : {};
        }
        declaredAfter(...prefixes: unknown[]) {
          const kwargs = typeof last === "object" ? prefixes.pop() : {};
          const last = prefixes[prefixes.length - 1];
          return this.run(kwargs, last);
        }
        defaulted(...prefixes: unknown[]) {
          const last = prefixes[prefixes.length - 1];
          return typeof last === "object" ? prefixes.pop() : { parameters: true };
        }
      }`,
    );
    const arms = (name: string) =>
      cls.instanceMethods.find((m) => m.name === name)!.skeleton!.filter((t) => !t.includes(":"));
    expect(arms("prefix")).toEqual([]);
    expect(arms("inline")).toEqual([]);
    expect(arms("nullSafe")).toEqual([]);
    expect(arms("otherNull")).toContain("if");
    for (const kept of ["notASplat", "notTheLast", "declaredAfter", "defaulted"]) {
      expect(arms(kept)).toEqual(["if"]);
    }
  });

  it("emits no arm for an optional positional bound ahead of a required one", () => {
    const cls = extractFromSource(
      `class Foo {
        update(id: unknown, attributes?: object) {
          if (attributes === undefined) [id, attributes] = [":all", id as object];
          return this.find(id, attributes);
        }
        testsTheEarlier(id: unknown, attributes?: object) {
          if (id === undefined) [id, attributes] = [":all", id];
        }
        movesSomethingElse(id: unknown, attributes?: object) {
          if (attributes === undefined) [id, attributes] = [":all", this.defaults()];
        }
        afterSideEffect(id: unknown, attributes?: object) {
          this.log(id);
          if (attributes === undefined) [id, attributes] = [":all", id];
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("update")).toEqual(["ref:find"]);
    expect(skeleton("testsTheEarlier")).toEqual(["if"]);
    expect(skeleton("movesSomethingElse")).toEqual(["if", "ref:defaults"]);
    expect(skeleton("afterSideEffect")).toEqual(["ref:log", "if"]);
  });

  it("still emits one arm per case clause that carries its own body", () => {
    const cls = extractFromSource(
      `class Foo {
        pick(kind: string) {
          switch (kind) {
            case "a":
              return this.a();
            case "b":
              return this.b();
          }
        }
      }`,
    );
    const pick = cls.instanceMethods.find((m) => m.name === "pick")!;
    expect(pick.skeleton!.filter((t) => t === "if")).toEqual(["if", "if"]);
  });

  it("emits one rescue per instanceof arm of a catch, in place of its if", () => {
    const cls = extractFromSource(
      `class Foo {
        translateException(e: Error) {
          try {
            this.run();
          } catch (error) {
            if (error instanceof Busy) return this.busy();
            else if (error instanceof Locked) return this.locked();
            throw error;
          }
        }
      }`,
    );
    const translate = cls.instanceMethods.find((m) => m.name === "translateException")!;
    expect(translate.skeleton).toEqual([
      "try",
      "ref:run",
      "rescue",
      "ref:busy",
      "rescue",
      "ref:locked",
    ]);
  });

  it("emits one rescue for an `||` of instanceof tests, as Ruby's `rescue A, B` is one clause", () => {
    const cls = extractFromSource(
      `export class Foo {
        cloneValue() {
          try {
            return this.clone();
          } catch (e) {
            if (e instanceof TypeError || e instanceof NoMethodError) return this.value();
            throw e;
          }
        }
      }`,
    );
    const cloneValue = cls.instanceMethods.find((m) => m.name === "cloneValue")!;
    expect(cloneValue.skeleton).toEqual(["try", "ref:clone", "rescue", "ref:value"]);
  });

  it("reads a typed catch's rethrow of the unmatched exception as no arm", () => {
    const cls = extractFromSource(
      `class Foo {
        guarded() {
          try {
            this.work();
          } catch (e) {
            if (!(e instanceof ArgumentError)) throw e;
            this.log(e);
          }
        }
        alternate() {
          try {
            this.work();
          } catch (e) {
            if (e instanceof ArgumentError) this.log(e);
            else throw e;
          }
        }
        reraised() {
          try {
            this.work();
          } catch (error) {
            if (error instanceof NoMethodError) {
              if (this.strict) throw error;
              this.log(error);
            } else {
              throw error;
            }
          }
        }
        fallsThrough() {
          try {
            this.work();
          } catch (e) {
            if (e instanceof InvalidForeignKey) this.warn(e);
            throw e;
          }
        }
        catchAll() {
          try {
            this.work();
          } catch (error) {
            if (error instanceof DatabaseAlreadyExists) return this.warn(error);
            this.log(error);
            throw error;
          }
        }
        wrapped() {
          try {
            this.work();
          } catch (e) {
            if (e instanceof NameError) throw new ArgumentError("m");
            throw e;
          }
        }
        catchAllElse() {
          try {
            this.commit();
          } catch (e) {
            if (e instanceof ConnectionFailed) {
              this.invalidate();
              throw e;
            } else {
              this.rollback();
              throw e;
            }
          }
        }
      }`,
    );
    const arms = (name: string) =>
      cls.instanceMethods
        .find((m) => m.name === name)!
        .skeleton!.filter((t) => !/^(ref|new|msg):/.test(t));
    expect(arms("guarded")).toEqual(["try", "rescue"]);
    expect(arms("alternate")).toEqual(["try", "rescue"]);
    expect(arms("reraised")).toEqual(["try", "rescue", "if", "throw"]);
    expect(arms("wrapped")).toEqual(["try", "rescue", "throw:ArgumentError"]);
    expect(arms("fallsThrough")).toEqual(["try", "rescue", "throw"]);
    expect(arms("catchAll")).toEqual(["try", "rescue", "throw"]);
    expect(arms("catchAllElse")).toEqual(["try", "rescue", "throw", "rescue", "throw"]);
  });

  it("reads `rtest(x) ? x : y` as the `or` of Ruby's `x || y`, not as an arm", () => {
    const cls = extractFromSource(
      `class Foo {
        delimiter() {
          return rtest(this.cache) ? this.cache : (this.cache = this.compute());
        }
        other() {
          return rtest(this.cache) ? this.compute() : this.fallback;
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("delimiter")).toEqual(["ref:rtest", "ref:cache", "or", "ref:compute"]);
    expect(skeleton("other")!.filter((t) => t === "if" || t === "or")).toEqual(["if"]);
  });

  it("reads `rtest(x) ? y : x` as the `and` of Ruby's `x && y`, not as an arm", () => {
    const cls = extractFromSource(
      `class Foo {
        isCurrentIsValue() {
          return rtest(this.peek()) ? this.match(this.peek()) : this.peek();
        }
      }`,
    );
    expect(cls.instanceMethods[0].skeleton).toEqual([
      "ref:rtest",
      "ref:peek",
      "and",
      "ref:match",
      "ref:peek",
    ]);
  });

  it("reads the `&block` popped off a splat as a parameter binding, not as an arm", () => {
    const cls = extractFromSource(
      `class Foo {
        validatesWith(...args: unknown[]) {
          const block = rbBlockGivenP(args[args.length - 1]) ? (args.pop() as Block) : undefined;
          for (const klass of args) this.build(klass, block);
        }
        other(...args: unknown[]) {
          const block = rbBlockGivenP(args[0]) ? args.pop() : undefined;
          return rbBlockGivenP(args[args.length - 1]) ? args.pop() : this.build(block);
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("validatesWith")).toEqual(["loop", "ref:build"]);
    expect(skeleton("other")!.filter((t) => t === "if")).toEqual(["if", "if"]);
  });

  it("reads a plain function popped off a splat as the `&block` binding too", () => {
    const cls = extractFromSource(
      `class Foo {
        withLock(...args: unknown[]) {
          const block = typeof args[args.length - 1] === "function" ? args.pop() : undefined;
          return typeof args[args.length - 1] === "string" ? args.pop() : this.transaction(block);
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("withLock")!.filter((t) => t === "if")).toEqual(["if"]);
  });

  it("reads the spread-forward of a captured `&block` as the block itself, not as an arm", () => {
    const cls = extractFromSource(
      `class Foo {
        validate(...args: unknown[]) {
          const block = rbBlockGivenP(args[args.length - 1]) ? args.pop() : undefined;
          this.setCallback("validate", ...args, ...(block !== undefined ? [block as Block] : []));
        }
        permit(...args: unknown[]) {
          const block = rbBlockGivenP(args[args.length - 1]) ? args.pop() : undefined;
          this.build(...args, ...(block ? [block] : []));
        }
        other(options: unknown, ...args: unknown[]) {
          const block = rbBlockGivenP(args[args.length - 1]) ? args.pop() : undefined;
          this.build(...(options !== undefined ? [options] : []), block);
        }
        uncaptured(block: unknown, ...args: unknown[]) {
          this.build(...args, ...(block !== undefined ? [block] : []));
        }
        shadowed(block: unknown, ...args: unknown[]) {
          for (const klass of args) {
            const block = rbBlockGivenP(args[args.length - 1]) ? args.pop() : undefined;
            this.build(klass, block);
          }
          this.build(...(block !== undefined ? [block] : []));
        }
        nested(...args: unknown[]) {
          const block = rbBlockGivenP(args[args.length - 1]) ? args.pop() : undefined;
          return () => this.build(...(block !== undefined ? [block] : []));
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("validate")).toEqual(["ref:setCallback"]);
    expect(skeleton("permit")).toEqual(["ref:build"]);
    expect(skeleton("other")!.filter((t) => t === "if")).toEqual(["if"]);
    expect(skeleton("uncaptured")!.filter((t) => t === "if")).toEqual(["if"]);
    expect(skeleton("shadowed")!.filter((t) => t === "if")).toEqual(["if"]);
    expect(skeleton("nested")!.filter((t) => t === "if")).toEqual(["if"]);
  });

  it("reads an own-property conditional as a class-level ivar read, not as an arm", () => {
    const cls = extractFromSource(
      `class Foo {
        static memo() {
          return (
            (Object.hasOwn(this, "_memo") ? this._memo : undefined) || (this._memo = this.build())
          );
        }
        static cast() {
          const name = Object.prototype.hasOwnProperty.call(this, "_name")
            ? (this as any)._name
            : null;
          return this.build(name);
        }
        static other(klass: typeof Foo) {
          const a = Object.hasOwn(this, "_memo") ? this._other : undefined;
          const b = Object.hasOwn(this, "_memo") ? klass._memo : undefined;
          return Object.hasOwn(this, "_memo") ? this._memo : this.build(a, b);
        }
      }`,
    );
    const skeleton = (name: string) => cls.classMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("memo")).toEqual(["or", "ref:build"]);
    expect(skeleton("cast")).toEqual(["ref:build"]);
    expect(skeleton("other")!.filter((t) => t === "if")).toEqual(["if", "if", "if"]);
  });

  it("emits or, not an arm, for a write guarded by the Ruby-falsiness of its own target", () => {
    const cls = extractFromSource(
      `class Foo {
        defaults(h: Record<string, unknown>, k: string, v: unknown) {
          if (h[k] == null || h[k] === false) h[k] = v;
        }
        truthy(h: Record<string, unknown>) { if (!rtest(h.a)) { h.a = this.build(); } }
        other(h: Record<string, unknown>) { if (h.a == null || h.a === false) h.b = 1; }
        unlessDefined() { if (this._x === undefined) this._x = 1; }
        nil(h: Record<string, unknown>) { if (h.a == null) h.a = 1; }
        orElse(h: Record<string, unknown>) { if (!rtest(h.a)) h.a = 1; else this.log(); }
        more(h: Record<string, unknown>) { if (!rtest(h.a)) { h.a = 1; this.log(); } }
      }`,
    );
    const arms = (name: string) =>
      cls.instanceMethods.find((m) => m.name === name)!.skeleton!.filter((t) => !t.includes(":"));
    expect(arms("defaults")).toEqual(["or"]);
    expect(arms("truthy")).toEqual(["or"]);
    for (const kept of ["other", "unlessDefined", "nil", "orElse", "more"]) {
      expect(arms(kept).filter((t) => t === "if")).toEqual(["if"]);
    }
  });

  it("emits or, not an arm, for a throw guarded by the Ruby-falsiness of the value then returned", () => {
    const cls = extractFromSource(
      `class Foo {
        bang(t: string) {
          const fk = this.find(t);
          if (!rtest(fk)) throw new ArgumentError("none");
          return fk!;
        }
        unless(t: string) {
          const fk = this.find(t);
          if (!rtest(fk)) throw new ArgumentError("none");
          this.log(fk);
        }
      }`,
    );
    const arms = (name: string) =>
      cls.instanceMethods
        .find((m) => m.name === name)!
        .skeleton!.filter((t) => !/^(ref|new|msg):/.test(t));
    expect(arms("bang")).toEqual(["or", "throw:ArgumentError"]);
    expect(arms("unless")).toEqual(["if", "throw:ArgumentError"]);
  });

  it("emits nothing for the guard that raises the ArgumentError Ruby raises binding the arguments", () => {
    const cls = extractFromSource(
      `class Foo {
        required(...columnNames: unknown[]) {
          const options = extractOptionsBang(columnNames);
          if (!("type" in options)) throw new ArgumentError("missing keyword: :type");
          return this.run(options);
        }
        positionalArray(columnNames: unknown[]) {
          const options = extractOptionsBang(columnNames);
          if (!("type" in options)) throw new ArgumentError("missing keyword: :type");
        }
        afterSideEffect(options: object) {
          this.log(options);
          if (!("type" in options)) throw new ArgumentError("missing keyword: :type");
        }
        notAnArgument(options: object) {
          const found = this.find(options);
          if (found === undefined) {
            throw new ArgumentError("wrong number of arguments (given 1, expected 2..3)");
          }
        }
        arity(columnName?: string) {
          if (columnName === undefined) {
            throw new ArgumentError("wrong number of arguments (given 1, expected 2..3)");
          }
          return this.run(columnName);
        }
        otherMessage(options: object) {
          if (!("type" in options)) throw new ArgumentError("type is required");
        }
        argc(x: unknown, y: unknown) {
          if (arguments.length !== 2) {
            throw new ArgumentError(
              \`wrong number of arguments (given \${arguments.length}, expected 2)\`,
            );
          }
          return this.run(x, y);
        }
        argcOtherMessage(x: unknown) {
          if (arguments.length !== 1) throw new ArgumentError("one argument, please");
        }
        popped(...classes: unknown[]) {
          const block = classes.pop() as () => unknown;
          const options = classes.pop() as object;
          if (!("role" in options)) throw new ArgumentError("missing keyword: :role");
          return this.run(classes, block);
        }
        poppedElsewhere(other: unknown[], ...classes: unknown[]) {
          const options = other.pop() as object;
          if (!("role" in options)) throw new ArgumentError("missing keyword: :role");
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("required")).toEqual(["ref:extractOptionsBang", "ref:run"]);
    expect(skeleton("arity")).toEqual(["ref:run"]);
    expect(skeleton("argc")).toEqual(["ref:run"]);
    expect(skeleton("popped")).toEqual(["ref:pop", "ref:pop", "ref:run"]);
    expect(skeleton("argcOtherMessage")!.filter((t) => !t.includes(":"))).toEqual(["if"]);
    const arms = (name: string) => skeleton(name)!.filter((t) => !t.includes(":"));
    for (const kept of [
      "positionalArray",
      "afterSideEffect",
      "notAnArgument",
      "otherMessage",
      "poppedElsewhere",
    ]) {
      expect(arms(kept)).toEqual(["if"]);
    }
  });

  it("carries the thrown class on the throw token", () => {
    const cls = extractFromSource(
      `class Foo {
        a() { throw new Boom("m"); }
        b() { throw new Errors.RecordNotSaved("m"); }
        c(e: Error) { throw e; }
        d() { throw new Boom("no " + x + \` in \${y}.\`); }
        e() { throw new Boom(this, text, "limit", "to be"); }
        f(e: Error) { throw excSetupMessage(new Boom("m"), e); }
        g(e: Error) { const err = Boom.withConfig("m", this.config); err.cause = e; throw err; }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("a")).toEqual(["throw:Boom", 'msg:Boom:["m"]', "new:Boom"]);
    expect(skeleton("f")).toContain('msg:Boom:["m"]');
    expect(skeleton("g")).toContain('msg:Boom:["m"]');
    expect(skeleton("d")).toContain('msg:Boom:["no","in","."]');
    expect(skeleton("e")!.filter((t) => t.startsWith("msg:"))).toEqual([
      'msg:Boom:["limit"]',
      'msg:Boom:["to be"]',
    ]);
    expect(skeleton("b")).toEqual([
      "throw:RecordNotSaved",
      'msg:RecordNotSaved:["m"]',
      "new:RecordNotSaved",
      "ref:RecordNotSaved",
    ]);
    expect(skeleton("c")).toEqual(["throw"]);
  });

  it("emits exactly one rescue for a catch with no instanceof chain", () => {
    const cls = extractFromSource(
      `class Foo {
        run() {
          try {
            this.work();
          } catch (error) {
            if (this.strict) throw error;
            this.log(error);
          }
        }
      }`,
    );
    const run = cls.instanceMethods.find((m) => m.name === "run")!;
    expect(run.skeleton).toEqual([
      "try",
      "ref:work",
      "rescue",
      "if",
      "ref:strict",
      "throw",
      "ref:log",
    ]);
  });

  it("emits a chained call's refs in evaluation order, receiver first", () => {
    const cls = extractFromSource(
      `class Foo {
        throughScope() {
          const scope = this.throughReflection.klass.unscoped();
          return new Preloader({ scope }).loaders;
        }
      }`,
    );
    const throughScope = cls.instanceMethods.find((m) => m.name === "throughScope")!;
    expect(throughScope.callSeq).toEqual([
      "throughReflection",
      "klass",
      "unscoped",
      "constructor",
      "loaders",
    ]);
    expect(throughScope.skeleton).toEqual([
      "ref:throughReflection",
      "ref:klass",
      "ref:unscoped",
      "new:Preloader",
      "ref:loaders",
    ]);
  });

  it("tokens a short-circuit operator as its own or/and token, between its operands", () => {
    const cls = extractFromSource(
      `class Foo {
        create() {
          return this.cached() ?? this.build();
        }
        fallback() {
          return this.cached() || this.build();
        }
        guard() {
          return this.cached() && this.build();
        }
        memo() {
          this._memo ??= this.build();
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("create")).toEqual(["ref:cached", "or", "ref:build"]);
    expect(skeleton("fallback")).toEqual(["ref:cached", "or", "ref:build"]);
    expect(skeleton("guard")).toEqual(["ref:cached", "and", "ref:build"]);
    expect(skeleton("memo")).toEqual(["ref:_memo", "or", "ref:build"]);
  });

  it("marks an instanceof narrowing a class-equality test on the same operand, and only that", () => {
    const cls = extractFromSource(
      `class Foo {
        eql(other: unknown) {
          return other instanceof Foo && this.constructor === other.constructor && rbEqual(this.a, other.a);
        }
        guard(other: unknown, x: unknown) {
          return x instanceof Foo && this.constructor === other.constructor;
        }
        lone(other: unknown) {
          return other instanceof Foo && rbEqual(this.a, other.a);
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("eql")).toEqual([
      "and:class-narrow",
      "ref:constructor",
      "ref:constructor",
      "and",
      "ref:rbEqual",
      "ref:a",
      "ref:a",
    ]);
    expect(skeleton("guard")).toEqual(["and", "ref:constructor", "ref:constructor"]);
    expect(skeleton("lone")).toEqual(["and", "ref:rbEqual", "ref:a", "ref:a"]);
  });

  it("marks a String test that excludes a Symbol as one test", () => {
    const cls = extractFromSource(
      `class Foo {
        group(column: string) {
          if (typeof column === "string" && !isSymbol(column)) column = sql(column);
        }
        other(column: string, x: string) {
          if (typeof column === "string" && !isSymbol(x)) column = sql(column);
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("group")).toEqual(["if", "and:string-not-symbol", "ref:isSymbol", "ref:sql"]);
    expect(skeleton("other")).toEqual(["if", "and", "ref:isSymbol", "ref:sql"]);
  });

  it("marks a type-test `||` chain on one operand with its when-list arity", () => {
    const cls = extractFromSource(
      `class Foo {
        quoted(other: unknown) {
          if (other instanceof Node || other instanceof Arel.Table || other instanceof SqlLiteral) return other;
        }
        set(values: unknown) {
          if (typeof values === "string" || values instanceof SqlLiteral || values instanceof BoundSqlLiteral) return;
        }
        join(relation: unknown) {
          if (typeof relation === "string" || relation instanceof SqlLiteral) return;
        }
        mixed(a: unknown, b: unknown) {
          if (a instanceof Node || b instanceof Node) return;
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("quoted")).toEqual(["if", "when:3", "ref:Table"]);
    expect(skeleton("set")).toEqual(["if", "or:string-subclass", "when:2"]);
    expect(skeleton("join")).toEqual(["if", "or:string-subclass"]);
    expect(skeleton("mixed")).toEqual(["if", "or"]);
  });

  it("absorbs exactly the four String subclasses the vendored Rails defines", () => {
    const named = ["SqlLiteral", "SafeBuffer", "StringInquirer", "RenderedViewContent"];
    expect(named.filter(isRubyStringSubclass)).toEqual(named);
    expect(["Chars", "BoundSqlLiteral", "String", "Symbol"].filter(isRubyStringSubclass)).toEqual(
      [],
    );
    const cls = extractFromSource(
      `class Foo {
        valid(number: unknown) {
          if (typeof number === "string" || number instanceof SafeBuffer) return;
        }
        quote(value: unknown) {
          if (typeof value === "string" || value instanceof Chars) return;
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("valid")).toEqual(["if", "or:string-subclass"]);
    expect(skeleton("quote")).toEqual(["if", "when:2"]);
  });

  it("tokens a nil-guard conditional apart from an ordinary one, in either polarity", () => {
    const cls = extractFromSource(
      `class Foo {
        guard(aliaz: string | null) {
          return aliaz == null ? null : new Lit(aliaz);
        }
        flipped(aliaz: string | undefined) {
          return aliaz !== undefined ? new Lit(aliaz) : undefined;
        }
        plain(aliaz: string | null) {
          return aliaz == null ? this.build() : new Lit(aliaz);
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("guard")).toEqual(["if:nil-guard", "new:Lit"]);
    expect(skeleton("flipped")).toEqual(["if:nil-guard", "new:Lit"]);
    expect(skeleton("plain")).toEqual(["if", "ref:build", "new:Lit"]);
  });

  it("tokens the unconditional loop a Ruby `retry` lowers to apart from a loop, and emits no arm for its rescue class guard", () => {
    const cls = extractFromSource(
      `class Foo {
        visit(object: unknown) {
          for (;;) {
            let name: string | undefined;
            try {
              return this.send(name!, object);
            } catch (e) {
              if (!(e instanceof NoMethodError)) throw e;
              if (this.respondTo(name!)) throw e;
              this.remember(object);
            }
          }
        }
        poll() {
          for (;;) {
            if (this.done()) return;
          }
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("visit")).toEqual([
      "loop:retry",
      "try",
      "ref:send",
      "rescue",
      "if",
      "ref:respondTo",
      "throw",
      "ref:remember",
    ]);
    expect(skeleton("poll")).toEqual(["loop", "if", "ref:done"]);
  });

  it("keeps the `if` and `throw` of a negated instanceof guard that throws something other than the catch binding", () => {
    const cls = extractFromSource(
      `class Foo {
        run(cause: Error) {
          try {
            this.work();
          } catch (error) {
            if (!(error instanceof Busy)) throw cause;
            this.retry();
          }
        }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "run")!.skeleton).toEqual([
      "try",
      "ref:work",
      "rescue",
      "if",
      "throw",
      "ref:retry",
    ]);
  });

  it("reads a loop that only pushes an awaited element as the `map` an awaiting `collect` block lowers to", () => {
    const cls = extractFromSource(
      `class Foo {
        async create(attributes: unknown[]) {
          const records: unknown[] = [];
          for (const attr of attributes) records.push(await this.create(attr));
          return records;
        }
        async braced(attributes: unknown[]) {
          const records: unknown[] = [];
          for (const attr of attributes) {
            records.push(await this.create(attr));
          }
          return records;
        }
        async guarded(attributes: unknown[]) {
          const records: unknown[] = [];
          for (const attr of attributes) {
            if (attr) records.push(await this.create(attr));
          }
          return records;
        }
        sync(attributes: unknown[]) {
          const records: unknown[] = [];
          for (const attr of attributes) records.push(this.build(attr));
          return records;
        }
        async block(queries: string[]) {
          const msgs: string[] = [];
          for (const sql of queries) {
            let msg = await this.clause(sql);
            if (sql) msg += this.render(sql);
            msgs.push(msg);
          }
          return msgs;
        }
        async skipping(queries: string[]) {
          const msgs: string[] = [];
          for (const sql of queries) {
            if (!sql) continue;
            const msg = await this.clause(sql);
            msgs.push(msg);
          }
          return msgs;
        }
        syncBlock(queries: string[]) {
          const msgs: string[] = [];
          for (const sql of queries) {
            const msg = this.render(sql);
            msgs.push(msg);
          }
          return msgs;
        }
        async cast(attributes: unknown[]) {
          const records: object[] = [];
          for (const attr of attributes) records.push((await this.create(attr)) as object);
          return records;
        }
        async spread(loaders: unknown[]) {
          const records: unknown[] = [];
          for (const l of loaders) records.push(...(await this.create(l)));
          return records;
        }
        syncSpread(loaders: unknown[]) {
          const records: unknown[] = [];
          for (const l of loaders) records.push(...this.build(l));
          return records;
        }
        async any(sources: unknown[]) {
          for (const source of sources) {
            const target = await this.clause(source);
            if (target ? this.render(target) : false) {
              return true;
            }
          }
          return false;
        }
        syncAny(sources: unknown[]) {
          for (const source of sources) {
            if (this.render(source)) return true;
          }
          return false;
        }
        async streamed(sources: AsyncIterable<unknown>) {
          for await (const source of sources) {
            if (await this.clause(source)) return true;
          }
          return false;
        }
        async finding(sources: unknown[]) {
          for (const source of sources) {
            if (await this.clause(source)) return source;
          }
          return null;
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("create")).toEqual(["ref:map", "ref:create"]);
    expect(skeleton("braced")).toEqual(["ref:map", "ref:create"]);
    expect(skeleton("guarded")).toEqual(["loop", "if", "ref:push", "ref:create"]);
    expect(skeleton("sync")).toEqual(["loop", "ref:push", "ref:build"]);
    expect(skeleton("block")).toEqual(["loop:collect", "ref:clause", "if", "ref:render"]);
    expect(skeleton("skipping")).toEqual(["loop", "if", "ref:clause", "ref:push"]);
    expect(skeleton("syncBlock")).toEqual(["loop", "ref:render", "ref:push"]);
    expect(skeleton("cast")).toEqual(["ref:map", "ref:create"]);
    expect(skeleton("spread")).toEqual(["loop:collect", "ref:create"]);
    expect(skeleton("syncSpread")).toEqual(["loop", "ref:push", "ref:build"]);
    expect(skeleton("any")).toEqual([
      "loop:predicate",
      "ref:clause",
      "if:predicate",
      "if",
      "ref:render",
    ]);
    expect(skeleton("syncAny")).toEqual(["loop", "if", "ref:render"]);
    expect(skeleton("finding")).toEqual(["loop", "if", "ref:clause"]);
    expect(skeleton("streamed")).toEqual(["loop", "if", "ref:clause"]);
  });

  it("reads a for-of that keeps its element on an awaited test as a filter", () => {
    // runnable.reject { |m| ran?(m) } / runnable.find_all { |m| ran?(m) }
    // (activerecord/lib/active_record/migration.rb:1460-1469).
    const cls = extractFromSource(
      `class Foo {
        async reject(runnable: unknown[]) {
          const kept: unknown[] = [];
          for (const m of runnable) {
            if (!(await this.isRan(m))) kept.push(m);
          }
          return kept;
        }
        async findAll(runnable: unknown[]) {
          const kept: unknown[] = [];
          for (const m of runnable) if (await this.isRan(m)) kept.push(m);
          return kept;
        }
        sync(runnable: unknown[]) {
          const kept: unknown[] = [];
          for (const m of runnable) if (this.isRan(m)) kept.push(m);
          return kept;
        }
        async mapped(runnable: unknown[]) {
          const kept: unknown[] = [];
          for (const m of runnable) if (await this.isRan(m)) kept.push(this.wrap(m));
          return kept;
        }
        async external(runnable: unknown[], seen: unknown[]) {
          for (const m of runnable) if (await this.isRan(m)) seen.push(m);
          for (const m of runnable) if (await this.isRan(m)) this.ran.push(m);
        }
        async consumed(runnable: unknown[]) {
          const kept: unknown[] = [];
          for (const m of runnable) if (!(await this.isRan(m))) kept.push(m);
          if (any(kept)) this.fail();
        }
        async discarded(runnable: unknown[]) {
          const kept: unknown[] = [];
          for (const m of runnable) if (await this.isRan(m)) kept.push(m);
        }
        async early(runnable: unknown[], done: boolean) {
          const kept: unknown[] = [];
          if (done) return kept;
          for (const m of runnable) if (await this.isRan(m)) kept.push(m);
          return undefined;
        }
        async elsewhere(runnable: unknown[]) {
          const kept: unknown[] = [];
          const visit = async () => {
            for (const m of runnable) if (await this.isRan(m)) kept.push(m);
          };
          await visit();
          return kept;
        }
        async alternate(runnable: unknown[]) {
          const kept: unknown[] = [];
          for (const m of runnable) {
            if (await this.isRan(m)) kept.push(m);
            else this.skip(m);
          }
          return kept;
        }
      }`,
    );
    const skeleton = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.skeleton;
    expect(skeleton("reject")).toEqual(["ref:filter", "ref:isRan"]);
    expect(skeleton("findAll")).toEqual(["ref:filter", "ref:isRan"]);
    expect(skeleton("consumed")).toEqual(["ref:filter", "ref:isRan", "if", "ref:any", "ref:fail"]);
    expect(skeleton("sync")).toEqual(["loop", "if", "ref:isRan", "ref:push"]);
    expect(skeleton("mapped")).toEqual(["loop", "if", "ref:isRan", "ref:push", "ref:wrap"]);
    expect(skeleton("alternate")).toEqual(["loop", "if", "ref:isRan", "ref:push", "ref:skip"]);
    expect(skeleton("discarded")).toEqual(["loop", "if", "ref:isRan", "ref:push"]);
    expect(skeleton("early")).toEqual(["if", "loop", "if", "ref:isRan", "ref:push"]);
    expect(skeleton("elsewhere")).toEqual(["loop", "if", "ref:isRan", "ref:push", "ref:visit"]);
    expect(skeleton("external")).toEqual([
      "loop",
      "if",
      "ref:isRan",
      "ref:push",
      "loop",
      "if",
      "ref:isRan",
      "ref:ran",
      "ref:push",
    ]);
  });

  it("marks a call made in a negated position with the ! prefix", () => {
    // The faithful port of ActiveSupport's `exclude?` (`!include?`); the
    // call ratchet requires the marker before crediting a negating alias.
    const cls = extractFromSource(
      `class Foo {
        check(xs: string[], set: Set<string>) {
          if (!xs.includes("a")) return true;
          if (!(set.has("b"))) return true;
          return set.has("c") || !this.loaded;
        }
      }`,
    );
    const check = cls.instanceMethods.find((m) => m.name === "check")!;
    expect(check.calls).toEqual([
      "!has",
      "!includes",
      "!loaded",
      ".has",
      ".includes",
      "@invoked:has",
      "@invoked:includes",
      "has",
      "includes",
      "loaded",
    ]);
  });

  it("marks a call whose predicate callback is negated with the ! prefix", () => {
    // The de-Morgan port of `@stack.none?(&:dirty?)`
    // (abstract/transaction.rb:573): the `!` sits inside the callback, and the
    // call ratchet requires the marker before crediting `none? -> every`.
    const cls = extractFromSource(
      `class Foo {
        restorable(stack: { isDirty(): boolean }[]) {
          return stack.every((t) => {
            if (t) return !t.isDirty();
            return true;
          });
        }
        expressionBodied(stack: { isDirty(): boolean }[]) {
          return stack.every((t) => !t.isDirty());
        }
        inverted(stack: { isDirty(): boolean }[]) {
          return stack.every((t) => t.isDirty());
        }
      }`,
    );
    const restorable = cls.instanceMethods.find((m) => m.name === "restorable")!;
    expect(restorable.calls).toContain("!every");
    const expressionBodied = cls.instanceMethods.find((m) => m.name === "expressionBodied")!;
    expect(expressionBodied.calls).toContain("!every");
    const inverted = cls.instanceMethods.find((m) => m.name === "inverted")!;
    expect(inverted.calls).toContain("every");
    expect(inverted.calls).not.toContain("!every");
  });

  it("marks a read off another object with the foreign-read prefix", () => {
    // `details.locale` names a member of `details`, not the same-file method
    // `locale` — the closure must not walk into that one (RFC 0108).
    const cls = extractFromSource(
      `class Foo {
        detailArgsForAny(details: { locale: string; formats: string[] }) {
          return [details.locale, details.formats, this.formats, Registry.defaults];
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "detailArgsForAny")!;
    // `formats` is read off `this` too, so it is the body's own; `defaults` is
    // read off a class reference, which the same file may well declare.
    expect(m.calls).toEqual([".locale", "defaults", "formats", "locale"]);
  });

  it("marks a .length property read, never a length() or size() call, as a native form", () => {
    const cls = extractFromSource(
      `class Foo {
        read(xs: string[]) {
          return xs.length;
        }
        called(rel: { length(): number; size(): number }) {
          return rel.length() + rel.size();
        }
      }`,
    );
    const read = cls.instanceMethods.find((m) => m.name === "read")!;
    expect(read.calls).toContain("@length");
    expect(read.calls).toContain("@length:xs");
    const called = cls.instanceMethods.find((m) => m.name === "called")!;
    expect(called.calls).not.toContain("@length");
  });

  it("names the receiver a .length read ends in", () => {
    const cls = extractFromSource(
      `class Foo {
        async exists(c: { selectRows(): Promise<unknown[]> }, result: { columns: string[] }) {
          return (await c.selectRows()).length === result.columns.length + wrap(ids).length;
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "exists")!;
    expect(m.calls).toEqual(
      expect.arrayContaining(["@length:selectRows", "@length:columns", "@length:wrap"]),
    );
  });

  it("names a memoized element receiver by the collection it indexes", () => {
    const cls = extractFromSource(
      `class Foo {
        assigns: Record<string, object> = {};
        assign(k: string, r: object) {
          Object.assign((this.assigns[k] ??= {}), r);
          Object.assign((this.other[k] ||= {}), r);
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "assign")!;
    expect(m.calls).toContain("@assign:assigns");
    expect(m.calls).not.toContain("@assign:other");
  });

  it("marks the native hash forms with the receiver each one ends in", () => {
    const cls = extractFromSource(
      `class Foo {
        options: Record<string, unknown> = {};
        key(options: Record<string, unknown>, opts: Record<string, Record<string, unknown>>, name: string) {
          return "a" in this.options || Object.hasOwn(options, "b") ||
            Object.prototype.hasOwnProperty.call(opts[name], "c");
        }
        remove(options: Record<string, unknown>, name: string) {
          delete this.options.a;
          delete options[name];
        }
        update(options: Record<string, unknown>, other: object) {
          Object.assign(this.options, other);
          Object.assign(options, other);
        }
        merge(options: Record<string, unknown>, opts: Record<string, object>, name: string) {
          return [{ ...this.options, a: 1 }, { ...options, ...opts[name] }];
        }
        eachPair(options: Record<string, unknown>) {
          for (const [k, v] of Object.entries(this.options)) use(k, v);
          for (const [k, v] of Object.entries(options)) use(k, v);
        }
      }`,
    );
    const marks = (name: string): string[] =>
      cls.instanceMethods
        .find((m) => m.name === name)!
        .calls!.filter((c) => /^@(in|delete|assign|spread|entries)\b/.test(c))
        .sort();
    expect(marks("key")).toEqual(["@in", "@in:options"]);
    expect(marks("remove")).toEqual(["@delete", "@delete:options"]);
    expect(marks("update")).toEqual(["@assign", "@assign:options"]);
    expect(marks("merge")).toEqual(["@spread", "@spread:options"]);
    expect(marks("eachPair")).toEqual(["@entries", "@entries:options"]);
  });

  it("marks an Object.hasOwn ternary reading its own literal key as a two-argument fetch", () => {
    const cls = extractFromSource(
      `class Foo {
        options: Record<string, unknown> = {};
        read(options: Record<string, unknown>) {
          return Object.hasOwn(options, "a") ? options.a : null;
        }
        indexed() {
          return Object.hasOwn(this.options, "a") ? this.options["a"] : 1;
        }
        other(options: Record<string, unknown>, name: string) {
          return [
            Object.hasOwn(options, "a") ? options.b : null,
            Object.hasOwn(options, name) ? options[name] : null,
            options.a ?? null,
          ];
        }
      }`,
    );
    const marks = (name: string): string[] =>
      cls.instanceMethods
        .find((m) => m.name === name)!
        .calls!.filter((c) => c.startsWith("@fetch"))
        .sort();
    expect(marks("read")).toEqual(["@fetch", "@fetch:options"]);
    expect(marks("indexed")).toEqual(["@fetch", "@fetch:options"]);
    expect(marks("other")).toEqual([]);
  });

  it("names a leading spread through super, superFn, `x || {}`, a string-keyed index and a conditional", () => {
    const cls = extractFromSource(
      `class Foo extends Bar {
        sup() {
          return { ...super.toH(), a: 1 };
        }
        fn(superFn: () => object) {
          return { ...superFn(), a: 1 };
        }
        ored(options: object | null) {
          return { ...(options || {}), allQueries: true };
        }
        keyed(result: Record<string, object>) {
          return { ...((result["path_params"] as object) ?? {}), ...result };
        }
        cond(parent: Foo | object) {
          return { ...(parent instanceof Foo ? parent.toH() : parent), ...this };
        }
      }`,
    );
    const marks = (name: string): string[] =>
      cls.instanceMethods
        .find((m) => m.name === name)!
        .calls!.filter((c) => /^@spread\b/.test(c))
        .sort();
    expect(marks("sup")).toEqual(["@spread", "@spread:super"]);
    expect(marks("fn")).toEqual(["@spread", "@spread:super"]);
    expect(marks("ored")).toEqual(["@spread", "@spread:options"]);
    expect(marks("keyed")).toEqual(["@spread", "@spread:pathParams"]);
    expect(marks("cond")).toEqual(["@spread", "@spread:parent", "@spread:toH"]);
  });

  it("marks a plain-object construction for HashWithIndifferentAccess.new, and nothing for new Foo()", () => {
    const cls = extractFromSource(
      `class Foo {
        empty() { return {}; }
        nullProto() { return Object.create(null); }
        hwia() { return new HashWithIndifferentAccess(); }
        other() { return new Foo(); }
        filled() { return { a: 1 }; }
      }`,
    );
    const object = (name: string): boolean =>
      cls.instanceMethods.find((m) => m.name === name)!.calls?.includes("@object") ?? false;
    expect(object("empty")).toBe(true);
    expect(object("nullProto")).toBe(true);
    expect(object("hwia")).toBe(true);
    expect(object("other")).toBe(false);
    expect(object("filled")).toBe(false);
  });

  it("names no receiver for a native hash form over an element access", () => {
    const cls = extractFromSource(
      `class Foo {
        key(opts: Record<string, object>, name: string) {
          return use("a" in opts[name]);
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "key")!;
    expect(m.calls!.filter((c) => /^@in(:|$)/.test(c))).toEqual(["@in"]);
  });

  it("marks no native hash form for Object.keys, a spreadless literal or a missing-keyword guard", () => {
    const cls = extractFromSource(
      `class Foo {
        keys(recv: object) {
          for (const k of Object.keys(recv)) use(k);
          return { a: 1, b: recv };
        }
        build(kwargs: { name?: string }) {
          if (!("name" in kwargs)) throw new ArgumentError("missing keyword: :name");
          return kwargs.name;
        }
      }`,
    );
    for (const m of cls.instanceMethods) {
      expect(m.calls!.filter((c) => /^@(in|delete|assign|spread|entries)\b/.test(c))).toEqual([]);
    }
  });

  it("records a call set for a body whose only names are native hash forms", () => {
    const cls = extractFromSource(
      `class Foo {
        key(options: Record<string, unknown>) {
          return "a" in options;
        }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "key")!.calls).toEqual([
      "@in",
      "@in:options",
    ]);
  });

  it("marks no native hash form for a defaulted read, which is not Hash#fetch", () => {
    const cls = extractFromSource(
      `class Foo {
        fetch(h: Record<string, unknown>, d: unknown) {
          return use(h.k ?? d, h["k"] ?? d);
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "fetch")!;
    expect(m.calls!.filter((c) => /^@(in|delete|assign|spread|entries)\b/.test(c))).toEqual([]);
    expect(
      significantCallsForReceivers({ fetch: ["local"] }, undefined, nativeForms(m), {
        fetch: ["h"],
      }).has("fetch"),
    ).toBe(true);
  });

  it("keeps the native hash forms out of the ORDER stream", () => {
    const cls = extractFromSource(
      `class Foo {
        merge(options: Record<string, unknown>, other: object) {
          if ("a" in options) delete options.a;
          Object.assign(options, other);
          for (const [k, v] of Object.entries(options)) use(k, v);
          return { ...options };
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "merge")!;
    expect(m.callSeq!.some((c) => c.startsWith("@"))).toBe(false);
  });

  it("marks the native value forms an Array, Hash, Numeric or String call ports as", () => {
    const cls = extractFromSource(
      `class Foo {
        ported(xs: unknown[], ys: unknown[], h: Record<string, number>, n: number, s: string) {
          xs.filter((x) => x != null);
          [...new Set(xs)];
          Array.from(new Set([...xs, ...ys]));
          xs.slice(0, 2);
          xs.slice(2);
          xs.filter((x) => x === 1).length;
          Object.fromEntries(xs as [string, number][]);
          xs.map((x, i) => [x, ys[i]]);
          Object.keys(h);
          Object.fromEntries(Object.entries(h).map(([k, v]) => [k, v + 1]));
          for (const v of Object.values(h)) use(v);
          ["a"].map((k) => h[k]);
          const copy = { ...h };
          const { a, "b": b, ...rest } = h;
          Number.parseInt(s, 10);
          Number.parseFloat(s);
          Math.sign(n) * Math.round(Math.abs(n));
          Number.isNaN(n);
          s.trim();
          s.trimEnd();
          s.endsWith("x") ? s.slice(0, -1) : s;
          s.replaceAll("%n", s);
          s.replace(/^-/, "");
        }
        replaced(h: { replace(a: string, b: string): void }, s: string) {
          h.replace("a", "b");
          s.replace("a", "b");
        }
        unported(xs: unknown[], h: Record<string, number>, n: number, s: string, k: string) {
          xs.filter((x) => x !== 1);
          xs.slice(1, 2);
          xs.sort((a, b) => 0);
          Number.parseInt(s);
          Math.round(n);
          Math.trunc(n);
          xs.toSorted();
          new Map(xs as [string, number][]);
          s.endsWith("x") ? k.slice(1) : s;
          s.endsWith("xy") ? s.slice(1) : s;
          const { [k]: picked, ...others } = h;
          const { only } = h;
          return { a: h.a };
        }
      }`,
    );
    const calls = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.calls ?? [];
    for (const form of [
      "compact",
      "toA",
      "uniq",
      "union",
      "take",
      "drop",
      "count",
      "toH",
      "zip",
      "keys",
      "values",
      "transformValues",
      "eachValue",
      "valuesAt",
      "dup",
      "except",
      "toI",
      "toF",
      "round",
      "isNaN",
      "trim",
      "trimEnd",
      "chomp",
      "gsub",
      "sub",
    ]) {
      expect(calls("ported")).toContain(`@${form}`);
    }
    for (const form of [
      "compact",
      "take",
      "sort",
      "toI",
      "toH",
      "round",
      "except",
      "dup",
      "chomp",
    ]) {
      expect(calls("unported")).not.toContain(`@${form}`);
    }
    expect(calls("replaced")).toContain("@sub");
    expect(calls("replaced").filter((c) => c === "@sub")).toHaveLength(1);
    expect(calls("replaced")).not.toContain("@gsub");
  });

  it("marks an unshift() call as a native form", () => {
    const cls = extractFromSource(
      `class Foo {
        updateCallbacks(targets: unknown[]) {
          targets.unshift(this);
        }
        prepended(mod: unknown) {
          prepend(this, mod);
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "updateCallbacks")!;
    expect(m.calls).toContain("@unshift");
    const prepended = cls.instanceMethods.find((m) => m.name === "prepended")!;
    expect(prepended.calls).not.toContain("@unshift");
  });

  it("marks a splice() that removes nothing as a native form", () => {
    const cls = extractFromSource(
      `class Foo {
        move(xs: unknown[], i: number, x: unknown) {
          xs.splice(i, 0, x);
        }
        remove(xs: unknown[], i: number) {
          xs.splice(i, 1);
        }
      }`,
    );
    const calls = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.calls;
    expect(calls("move")).toContain("@splice");
    expect(calls("remove")).not.toContain("@splice");
  });

  it("marks a dynamic import() of a computed specifier as a native form, not a literal one", () => {
    const cls = extractFromSource(
      `class Foo {
        async loadMigration(href: string) {
          return await import(href);
        }
        async lazy() {
          return await import("../migration.js");
        }
      }`,
    );
    const loaded = cls.instanceMethods.find((m) => m.name === "loadMigration")!;
    expect(loaded.calls).toContain("@import");
    const lazy = cls.instanceMethods.find((m) => m.name === "lazy")!;
    expect(lazy.calls ?? []).not.toContain("@import");
  });

  it("marks only a promise-settling setTimeout as the native form of Kernel#sleep", () => {
    const cls = extractFromSource(
      `class Foo {
        backoff(counter: number): Promise<void> {
          return new Promise((resolve) => setTimeout(resolve, 0.1 * counter * 1000));
        }
        poll(): void {
          setInterval(() => this.backoff(1), 1000);
        }
        deadline(): void {
          setTimeout(() => this.reap(), 1000);
        }
        schedule(tick: () => void): void {
          setTimeout(tick, 1000);
        }
        reap(): void {}
      }`,
    );
    const calls = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.calls ?? [];
    expect(calls("backoff")).toContain("@timer");
    expect(calls("poll")).not.toContain("@timer");
    expect(calls("deadline")).not.toContain("@timer");
    expect(calls("schedule")).not.toContain("@timer");
  });

  it("credits new Enumerable(x).m(...) as the call m, with no construction", () => {
    const cls = extractFromSource(
      `import { Enumerable } from "@blazetrails/ruby-compat";
      class Foo {
        split(xs: unknown[]) {
          return new Enumerable(xs).partition((x) => x);
        }
      }`,
    );
    const calls = cls.instanceMethods.find((m) => m.name === "split")!.calls;
    expect(calls).toContain("partition");
    expect(calls).not.toContain("constructor");
    const local = extractFromSource(
      `class Foo {
        split(xs: unknown[]) {
          return new Enumerable(xs).partition((x) => x);
        }
      }`,
    );
    expect(local.instanceMethods.find((m) => m.name === "split")!.calls).toContain("constructor");
  });

  it("does not credit rbFSend of a string-literal name as a call to that name", () => {
    const cls = extractFromSource(
      `class Foo {
        first(records: unknown[], limit: number) {
          return rbFSend(records, "limit", limit);
        }
        assign(record: object, k: string, v: unknown) {
          return rbFSend(record, "write", v);
        }
        dispatch(record: object, name: string) {
          return rbFSend(record, name);
        }
      }`,
    );
    const calls = (name: string) => cls.instanceMethods.find((m) => m.name === name)!.calls;
    expect(calls("first")).toContain("rbFSend");
    expect(calls("first")).not.toContain("limit");
    expect(calls("assign")).not.toContain("write");
    expect(calls("dispatch")).toEqual(["@invoked:rbFSend", "rbFSend"]);
  });

  it("records rbProcCall as a call to Ruby's call", () => {
    const cls = extractFromSource(
      `class Foo {
        call(env: object) {
          return rbProcCall(this.app, env);
        }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "call")!.calls).toEqual(
      expect.arrayContaining(["rbProcCall", "call"]),
    );
  });

  it("marks a call INVOKED on another object with the foreign-read prefix", () => {
    // `details.digest(x)` runs a member of `details`, not the same-file method
    // `digest` — the closure must not union that one's call-set (RFC 0108).
    const cls = extractFromSource(
      `class Foo {
        cacheKey(details: { digest(x: string): string }) {
          return details.digest(this.name) + Registry.defaults();
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "cacheKey")!;
    // `defaults` is called on a class reference, whose static of that name may
    // genuinely be a same-file member, so it stays resolvable.
    expect(m.calls).toEqual([
      ".digest",
      "@invoked:defaults",
      "@invoked:digest",
      "defaults",
      "digest",
      "name",
    ]);
  });

  it("keeps a name resolvable when the same body also calls it on this", () => {
    const cls = extractFromSource(
      `class Foo {
        cacheKey(details: { digest(x: string): string }) {
          return details.digest("a") + this.digest("b");
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "cacheKey")!;
    expect(m.calls).toEqual(["@invoked:digest", "digest"]);
  });

  it("does not mark the identifier an X.call(...) dispatch credits", () => {
    // The `this`-typed mixin convention (docs/porting/modules.md): `emitJoinPlan` really is a
    // same-file body, so it must stay resolvable by the closure.
    const cls = extractFromSource(
      `class Foo {
        build() { return emitJoinPlan.call(this, 1); }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "build")!;
    expect(m.calls).toEqual([
      ".call",
      "@invoked:call",
      "@invoked:emitJoinPlan",
      "call",
      "emitJoinPlan",
    ]);
  });

  it("does not mark a call the ! does not actually negate", () => {
    // `!a &&` binds the negation to `a`; `!!` is a truthiness cast, not a
    // negation — crediting either would be the same false positive the marker
    // exists to prevent.
    const cls = extractFromSource(
      `class Foo {
        check(a: boolean, xs: string[]) {
          if (!!xs.includes("a")) return true;
          return !a && xs.includes("b");
        }
      }`,
    );
    const check = cls.instanceMethods.find((m) => m.name === "check")!;
    expect(check.calls).toEqual([".includes", "@invoked:includes", "includes"]);
  });

  it("omits calls entirely for a body that invokes nothing", () => {
    // No calls and no property reads — a pure arithmetic return.
    const cls = extractFromSource(`class Foo { id() { return 1 + 2; } }`);
    const id = cls.instanceMethods.find((m) => m.name === "id")!;
    expect(id.calls).toBeUndefined();
  });

  it('records a bare super(...) call as "super"', () => {
    const cls = extractFromSource(
      `class Foo extends Bar {
        constructor() {
          super(1, 2);
          this.init();
        }
      }`,
    );
    const ctor = cls.instanceMethods.find((m) => m.name === "constructor")!;
    expect(ctor.calls).toEqual(["@invoked:init", "@invoked:super", "init", "super"]);
  });

  it('records super.foo() as the property name, not "super"', () => {
    const cls = extractFromSource(
      `class Foo extends Bar {
        save() { super.save(); }
      }`,
    );
    const save = cls.instanceMethods.find((m) => m.name === "save")!;
    expect(save.calls).toEqual(["@invoked:save", "save"]);
  });

  it("credits X.call(...)/X.apply(...) to the dispatched identifier as well as call/apply", () => {
    // Mirrors locking/pessimistic.ts `withLock` → `lockBang.call(instance, ...)`,
    // the `lock!` port invoked indirectly inside the wrapping transaction.
    const cls = extractFromSource(
      `class Foo {
        withLock(lock) {
          this.transaction(() => {
            lockBang.call(this, lock);
            helper.apply(this, [1]);
          });
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "withLock")!;
    // Additive: the dispatched identifier is credited alongside the literal
    // call/apply name (so a Ruby `Proc#call` match is never lost).
    expect(m.calls).toEqual([
      ".apply",
      ".call",
      "@invoked:apply",
      "@invoked:call",
      "@invoked:helper",
      "@invoked:lockBang",
      "@invoked:transaction",
      "apply",
      "call",
      "helper",
      "lockBang",
      "transaction",
    ]);
  });

  it('records `new Foo(...)` as a "constructor" call (Ruby `Foo.new`)', () => {
    // Ruby `StatementPool.new(...)` records the call `new`, which conventions.ts
    // maps to the TS `constructor`. A direct return and a local-bound-then-
    // returned instantiation must produce the IDENTICAL call-set — the body
    // shape is irrelevant (#4284's buildStatementPool false positive).
    const direct = extractFromSource(
      `class Foo { build() { return new StatementPool(c, typeCast(this._x)); } }`,
    );
    const bound = extractFromSource(
      `class Foo {
        build() {
          const pool = new StatementPool(c, typeCast(this._x));
          pool.y = 1;
          return pool;
        }
      }`,
    );
    // `_x` is the non-callee read inside `typeCast(this._x)`, credited as a call.
    const expected = ["@invoked:typeCast", "_x", "constructor", "typeCast"];
    expect(direct.instanceMethods.find((m) => m.name === "build")!.calls).toEqual(expected);
    expect(bound.instanceMethods.find((m) => m.name === "build")!.calls).toEqual(expected);
  });

  it("resolves a one-level delegation to a private helper's call-set", () => {
    // `build()` delegates to a single-statement helper that does the `new`;
    // the helper's calls (here `constructor`) are credited back to `build` so
    // extracting an instantiation into a one-liner is parity-equivalent.
    const cls = extractFromSource(
      `class Foo {
        build() { return this.makePool(c); }
        private makePool(c) { return new StatementPool(c, this._x); }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "build")!.calls).toEqual([
      "@invoked:makePool",
      "_x",
      "constructor",
      "makePool",
    ]);
  });

  it("resolves delegation ONE level only (no transitive chasing)", () => {
    // build → mid → leaf. `build` inherits `mid`'s DIRECT calls (`leaf`), but
    // NOT `leaf`'s body calls (`constructor`) — that would be a second level.
    const cls = extractFromSource(
      `class Foo {
        build() { return this.mid(); }
        private mid() { return this.leaf(); }
        private leaf() { return new Pool(); }
      }`,
    );
    const byName = Object.fromEntries(cls.instanceMethods.map((m) => [m.name, m.calls]));
    expect(byName["build"]).toEqual(["@invoked:leaf", "@invoked:mid", "leaf", "mid"]);
    expect(byName["mid"]).toEqual(["@invoked:leaf", "constructor", "leaf"]);
  });

  it("does not credit delegation to an unknown / inherited helper", () => {
    // `inheritedHook` is not a method of this class — nothing to union, and the
    // delegating method keeps only the literal call name.
    const cls = extractFromSource(`class Foo { build() { return this.inheritedHook(); } }`);
    expect(cls.instanceMethods.find((m) => m.name === "build")!.calls).toEqual([
      "@invoked:inheritedHook",
      "inheritedHook",
    ]);
  });

  it("does not merge a same-named static helper into a `this.helper()` delegation", () => {
    // `this.makePool()` dispatches to the INSTANCE helper (which makes no call);
    // the static `makePool` (`new Pool()`) shares the name but has a separate
    // `Class.makePool(...)` call site and must not leak its `constructor` in.
    const cls = extractFromSource(
      `class Foo {
        build() { return this.makePool(); }
        private makePool() { return cached(); }
        private static makePool() { return new Pool(); }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "build")!.calls).toEqual([
      "@invoked:cached",
      "@invoked:makePool",
      "cached",
      "makePool",
    ]);
  });

  it("suppresses the call-set of a same-named namespace-delegation wrapper", () => {
    // `buildJoins(arel) { _qm.buildJoins.call(this, arel); }` in relation.ts is a
    // Rails-layout wrapper whose real body lives in relation/query-methods.ts. Its
    // literal call-set (`buildJoins`, `call`) would flag every Ruby call as
    // phantom-missing, so the wrapper contributes no call-set — the canonical
    // module-function candidate is the one compare uses instead.
    const cls = extractFromSource(
      `import * as _qm from "./query-methods.js";
       import * as _fm from "./finder-methods.js";
       class Foo {
        private buildJoins(arel) { _qm.buildJoins.call(this, arel); }
        private buildJoinDependencies() { return _qm.buildJoinDependencies.call(this); }
        applyJoinDependency(eager) { return _fm.applyJoinDependency(this, eager); }
      }`,
    );
    const byName = Object.fromEntries(cls.instanceMethods.map((m) => [m.name, m.calls]));
    expect(byName["buildJoins"]).toBeUndefined();
    expect(byName["buildJoinDependencies"]).toBeUndefined();
    // Direct-call form (no `.call`) is also a self-delegation.
    expect(byName["applyJoinDependency"]).toBeUndefined();
  });

  it("suppresses a same-named static namespace-delegation wrapper", () => {
    // `Base.establishConnection` delegates to `ConnectionHandling.establishConnection`.
    const cls = extractFromSource(
      `import * as ConnectionHandling from "./connection-handling.js";
       class Foo {
        static establishConnection(config) { return ConnectionHandling.establishConnection(this, config); }
      }`,
    );
    expect(cls.classMethods.find((m) => m.name === "establishConnection")!.calls).toBeUndefined();
  });

  it("does NOT suppress a namespace delegation to a DIFFERENTLY-named function", () => {
    // Only a wrapper whose delegate matches its own name is the double-attributed
    // duplicate; a rename-delegation is a genuine (thin) body worth comparing.
    const cls = extractFromSource(
      `import * as _qm from "./query-methods.js";
       class Foo { buildJoins(arel) { _qm.emitJoinPlan.call(this, arel); } }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "buildJoins")!.calls).toEqual([
      ".call",
      ".emitJoinPlan",
      "@invoked:call",
      "call",
      "emitJoinPlan",
    ]);
  });

  it("records the delegation edge of an accessor-forwarding method", () => {
    // The `PostgreSQLAdapter` → `PostgreSQLSchemaStatements` shape: trails puts
    // the Rails `PostgreSQL::SchemaStatements` port in its own class and reaches
    // it through an accessor, so the port is invisible to includes/extends.
    const cls = extractFromSource(
      `class PostgreSQLSchemaStatements {
         indexes(tableName) { return []; }
         databaseExists(name) { return true; }
       }
       class PostgreSQLAdapter {
         private pgSchemaStatements(): PostgreSQLSchemaStatements { return this.stmts; }
         indexes(tableName) { return this.pgSchemaStatements().indexes(tableName); }
         async databaseExists(name) { return await this.pgSchemaStatements().databaseExists(name); }
       }`,
      "PostgreSQLAdapter",
    );
    const byName = Object.fromEntries(cls.instanceMethods.map((m) => [m.name, m.delegatesTo]));
    expect(byName["indexes"]).toBe("PostgreSQLSchemaStatements");
    expect(byName["databaseExists"]).toBe("PostgreSQLSchemaStatements");
    expect(byName["pgSchemaStatements"]).toBeUndefined();
    expect(cls.delegatesTo).toEqual(["PostgreSQLSchemaStatements"]);
  });

  it("records no delegation edge for a differently-named or in-class forward", () => {
    // Only a SAME-NAMED forward off another object models a moved Rails module;
    // a rename-forward and plain `this.helper()` dispatch are ordinary bodies.
    const cls = extractFromSource(
      `class Helper { indexes(t) { return []; } indexNames(t) { return []; } }
       class Foo {
         private helper(): Helper { return this.h; }
         indexes(t) { return this.helper().indexNames(t); }
         columns(t) { return this.loadColumns(t); }
       }`,
    );
    expect(cls.instanceMethods.every((m) => m.delegatesTo === undefined)).toBe(true);
    expect(cls.delegatesTo).toBeUndefined();
  });

  it("records the delegation edge of a property-accessor forward and a static forward", () => {
    const cls = extractFromSource(
      `class Stmts { indexes(t) { return []; } static reset() {} }
       class Foo {
         private readonly stmts: Stmts;
         indexes(t) { return this.stmts.indexes(t); }
         static reset() { return this.stmts.reset(); }
       }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "indexes")!.delegatesTo).toBe("Stmts");
    expect(cls.delegatesTo).toEqual(["Stmts"]);
  });

  it("records no delegation edge when the target type lacks the forwarded member", () => {
    // The forward must land on a declaration of the same name; a receiver typed
    // as something that does not declare it names no port to credit.
    const cls = extractFromSource(
      `class Stmts { columns(t) { return []; } }
       class Foo {
         private stmts(): Stmts { return this.s; }
         indexes(t) { return this.stmts().indexes(t); }
       }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "indexes")!.delegatesTo).toBeUndefined();
  });

  it("records no delegation edge when the accessor's type is unresolved", () => {
    // Resolution is checker-only: an accessor with no resolvable declaring type
    // records nothing rather than falling back to a name- or path-based guess,
    // which would cross-credit sibling adapter implementations.
    const cls = extractFromSource(
      `class Foo {
         indexes(t) { return this.untyped().indexes(t); }
       }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "indexes")!.delegatesTo).toBeUndefined();
  });

  it("does NOT suppress a same-named delegation whose receiver is unbound", () => {
    // A receiver that resolves to no symbol (only possible for a genuinely unbound
    // identifier — non-compiling code) fails toward tracking: keep the extracted
    // call-set rather than risk a false-positive suppression that drops a real body.
    const cls = extractFromSource(
      `class Foo { buildJoins(arel) { unbound.buildJoins.call(this, arel); } }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "buildJoins")!.calls).toEqual([
      ".buildJoins",
      ".call",
      "@invoked:call",
      "buildJoins",
      "call",
    ]);
  });

  it("does NOT suppress a `this`-delegation with a matching name (delegatedHelper path)", () => {
    // A same-class `this.helper()` delegation is handled by delegatedHelper, not
    // suppressed — its helper's call-set is unioned in as usual.
    const cls = extractFromSource(
      `class Foo {
        build() { return this.build_(); }
        private build_() { return new Pool(); }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "build")!.calls).toEqual([
      "@invoked:build_",
      "build_",
      "constructor",
    ]);
  });

  it("keeps a hoisted closure's calls OUT of the order stream, but in the call set", () => {
    // `ConnectionPool#unpin_connection!` writes the critical section as a Ruby
    // block on `lock.synchronize`, so `checkin` follows `lock`. Ours hoists the
    // same body into a local (the non-locking branch runs it bare), which must
    // not pull `checkin` ahead of the `lock` read — and Ruby itself records a
    // `caller = lambda do … end` at its definition, so the order stream cannot
    // pick either side: it skips the body.
    const cls = extractFromSource(
      `class Foo {
        unpin() {
          const block = () => { this.checkin(); };
          this.connection.lock.synchronize(block);
        }
      }`,
    );
    const unpin = cls.instanceMethods.find((m) => m.name === "unpin")!;
    expect(unpin.callSeq).toEqual(["connection", "lock", "synchronize"]);
    expect(unpin.calls).toEqual([
      ".lock",
      ".synchronize",
      "@invoked:checkin",
      "@invoked:synchronize",
      "checkin",
      "connection",
      "lock",
      "synchronize",
    ]);
  });

  it("marks a moduleEval / classEval callback's first calls in the order stream, plain in the call set", () => {
    const cls = extractFromSource(
      `class Foo {
        generate(m: string, ok: boolean) {
          if (ok) {
            this.moduleEval((mod) => { mod[m] = () => this.scoping(() => this.evalOnly()); });
          } else {
            this.defineMethod(m, () => this.scoping(() => 2));
          }
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "generate")!;
    expect(m.callSeq).toEqual(["moduleEval", "%scoping", "%evalOnly", "defineMethod", "scoping"]);
    expect(m.calls).toEqual([
      "@invoked:defineMethod",
      "@invoked:evalOnly",
      "@invoked:moduleEval",
      "@invoked:scoping",
      "defineMethod",
      "evalOnly",
      "moduleEval",
      "scoping",
    ]);
  });

  it("drops a hoisted closure's name even when the enclosing body calls it too", () => {
    // Deliberate over-drop: the enclosing occurrence is no less ambiguous than
    // the closure's. Ruby's counterpart may be either the lambda-at-definition
    // position or the block-at-call one, so neither TS occurrence can be
    // matched against it. The call SET still records the name.
    const cls = extractFromSource(
      `class Foo {
        touchCallbacks() {
          const cb = () => { this.touchRecord(); };
          this.afterCreate(cb);
          this.afterUpdate(() => { this.touchRecord(); });
        }
      }`,
    );
    const m = cls.instanceMethods.find((x) => x.name === "touchCallbacks")!;
    expect(m.callSeq).toEqual(["afterCreate", "afterUpdate"]);
    expect(m.calls).toEqual([
      "@invoked:afterCreate",
      "@invoked:afterUpdate",
      "@invoked:touchRecord",
      "afterCreate",
      "afterUpdate",
      "touchRecord",
    ]);
  });

  it("keeps an INLINE function argument in the order stream", () => {
    // Only a local binding is ambiguous; a function passed as an argument is
    // the port's spelling of a Ruby block and stays deferred-but-recorded.
    const cls = extractFromSource(
      `class Foo {
        unpin() {
          this.connection.lock.synchronize(() => { this.checkin(); });
        }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "unpin")!.callSeq).toEqual([
      "connection",
      "lock",
      "synchronize",
      "checkin",
    ]);
  });

  it("does NOT suppress an in-class instance→static delegation (class receiver)", () => {
    // `QueryAttribute#withCastValue` delegates to its own static of the same name,
    // but the body has real reads (`this.name`, `this.type`) that must be kept.
    // The receiver is a CLASS, not a namespace/module, so it is not a wrapper.
    const cls = extractFromSource(
      `class QueryAttribute {
        static withCastValue(name, value, type) { return new QueryAttribute(name, value, type); }
        withCastValue(value) { return QueryAttribute.withCastValue(this.name, value, this.type); }
      }`,
      "QueryAttribute",
    );
    const inst = cls.instanceMethods.find((m) => m.name === "withCastValue")!;
    expect(inst.calls).toEqual(["@invoked:withCastValue", "name", "type", "withCastValue"]);
  });

  it("captures calls in object-literal mixin methods (include(Host, Mod) pattern)", () => {
    const methods = objectLiteralMethods(
      `export const QueryMethods = {
        where(opts: object) { this.spawn(); buildWhere(opts); },
        toArrow: () => { records(); },
      };`,
    );
    const byName = Object.fromEntries(methods.map((m) => [m.name, m.calls]));
    expect(byName["where"]).toEqual([
      "@invoked:buildWhere",
      "@invoked:spawn",
      "buildWhere",
      "spawn",
    ]);
    expect(byName["toArrow"]).toEqual(["@invoked:records", "records"]);
  });

  it("credits a get-accessor value READ as a call (Ruby reader-call semantics)", () => {
    // `this.joinsValues` is the faithful TS mirror of Ruby's `joins_values`
    // method send — a bare read, since Ruby has no attribute reads, only calls.
    // The accessor-backed value read must be credited to the ported call set.
    const cls = extractFromSource(
      `class Foo {
        buildJoins() {
          const j = this.joinsValues;
          return this.leftOuterJoinsValues.concat(j);
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "buildJoins")!;
    expect(m.calls).toEqual([
      ".concat",
      "@invoked:concat",
      "concat",
      "joinsValues",
      "leftOuterJoinsValues",
    ]);
  });

  it("does not double-record a call's callee property as a value read", () => {
    // `this.joinsValues(...)` — the callee `joinsValues` is recorded ONCE by the
    // call branch; the read-crediting branch must skip the callee access so the
    // name is not counted twice (it is de-duped anyway, but the branch must not
    // fire on a callee).
    const cls = extractFromSource(`class Foo { run() { this.joinsValues(); } }`);
    const m = cls.instanceMethods.find((m) => m.name === "run")!;
    expect(m.calls).toEqual(["@invoked:joinsValues", "joinsValues"]);
  });

  it("does not credit an assignment target as a value read (write mirrors the setter)", () => {
    // `this.joinsValues = x` mirrors Ruby's writer send `joins_values=`, not the
    // reader `joins_values`; crediting the reader name would be unfaithful and
    // make the call set depend on body shape. The RHS read `x.dup` still counts.
    const cls = extractFromSource(`class Foo { reset(x) { this.joinsValues = x.dup; } }`);
    const m = cls.instanceMethods.find((m) => m.name === "reset")!;
    expect(m.calls).toEqual([".dup", "dup"]);
  });

  it("does not credit a destructuring-assignment target as a value read", () => {
    // A property access nested in a destructuring LHS is still a write, mirroring
    // the `foo=` setter — array-pattern (`[this.foo] = arr`) and object-pattern
    // (`({ a: this.bar } = obj)`) targets must be skipped, while the RHS reads
    // (`arr.pop`, `obj.build`) are still credited.
    const cls = extractFromSource(
      `class Foo {
        reset(arr, obj) {
          [this.foo] = arr.pop();
          ({ a: this.bar } = obj.build());
        }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "reset")!;
    expect(m.calls).toEqual([".build", ".pop", "@invoked:build", "@invoked:pop", "build", "pop"]);
  });
});

describe("body call capture — renamed-import aliases", () => {
  it("credits a renamed-import call back to the original imported name", () => {
    // Mirrors touch-later.ts `touchDeferredAttributes` → `timestampTouch.call(...)`
    // where `import { touch as timestampTouch } from "./timestamp.js"`.
    const info = extractFromFiles("/p", {
      "timestamp.ts": `export function touch(): void {}`,
      "touch-later.ts": `
        import { touch as timestampTouch } from "./timestamp.js";
        export class TouchLater {
          touchDeferredAttributes(): void {
            timestampTouch.call(this, { time: 1 });
            timestampTouch();
          }
        }
      `,
    });
    const cls = info.classes["touch-later.ts:TouchLater"];
    const m = cls.instanceMethods.find((m) => m.name === "touchDeferredAttributes")!;
    // `touch` (resolved from `timestampTouch` via both the aliased direct call
    // and the `.call` dispatch) plus the retained literal `call`.
    expect(m.calls).toEqual([
      ".call",
      "@invoked:call",
      "@invoked:timestampTouch",
      "@invoked:touch",
      "call",
      "timestampTouch",
      "touch",
    ]);
  });

  it("does not leak one file's aliases into another", () => {
    const info = extractFromFiles("/p", {
      "a.ts": `
        import { touch as renamed } from "./b.js";
        export class A { run(): void { renamed(); } }
      `,
      "b.ts": `
        export function touch(): void {}
        export class B { go(): void { renamed(); } }
      `,
    });
    // In b.ts, `renamed` is an undeclared identifier — it must stay "renamed",
    // proving a.ts's alias map was cleared before b.ts was walked.
    expect(info.classes["a.ts:A"].instanceMethods.find((m) => m.name === "run")!.calls).toEqual([
      "@invoked:renamed",
      "@invoked:touch",
      "renamed",
      "touch",
    ]);
    expect(info.classes["b.ts:B"].instanceMethods.find((m) => m.name === "go")!.calls).toEqual([
      "@invoked:renamed",
      "renamed",
    ]);
  });
});

describe("body call capture — ruby-compat renamed imports", () => {
  it("credits a rename forced by a module-level homonym to the original export", () => {
    const info = extractFromFiles("/p", {
      "finder.ts": `
        import { first as aryFirst } from "@blazetrails/ruby-compat";
        export function first(this: any): unknown { return aryFirst(this.records); }
      `,
    });
    expect(fileFunctionsOf(info, "finder.ts").find((f) => f.name === "first")!.calls).toEqual([
      "@invoked:aryFirst",
      "@invoked:first",
      "aryFirst",
      "first",
      "records",
    ]);
  });

  it("keeps the local name of a rename toward the Ruby name", () => {
    const info = extractFromFiles("/p", {
      "insp.ts": `
        import { rbInspect as inspect } from "@blazetrails/ruby-compat";
        export function show(x: unknown): unknown { return inspect(x); }
      `,
    });
    expect(fileFunctionsOf(info, "insp.ts").find((f) => f.name === "show")!.calls).toEqual([
      "@invoked:inspect",
      "inspect",
    ]);
  });
});

describe("extractFileConstants", () => {
  it("captures exported const + public static readonly literals, excludes the rest", () => {
    const src = `export const BATCH = 1000; export let MUTABLE = 1; const PRIVATE = 2;
      class C { static readonly PUBLIC = "x"; private static readonly SECRET = 3;
        static readonly DYNAMIC = compute(); }`;
    expect(extractFileConstants(compile(src).sourceFile)).toEqual({
      BATCH: { kind: "int", value: "1000" },
      PUBLIC: { kind: "string", value: "x" },
    });
  });
});

describe("extractFileConstants of a data-position Symbol", () => {
  it("captures Symbol.for as a symbol literal", () => {
    expect(
      extractFileConstants(compile(`export const KIND = Symbol.for("kind");`).sourceFile),
    ).toEqual({ KIND: { kind: "symbol", value: "kind" } });
  });

  it("reads no brand or protocol symbol as one", () => {
    const src = `export const BRAND = Symbol.for("@blazetrails/activemodel:brand");
      export const INSPECT = Symbol.for("nodejs.util.inspect.custom");`;
    expect(extractFileConstants(compile(src).sourceFile)).toEqual({});
  });
});

describe("extractInternalFileConstants", () => {
  it("names the exported consts an @internal tag holds out of the surface", () => {
    const src = `/** @internal */ export const HIDDEN = 1;
      export const SHOWN = 2;
      /** @internal */ export const NOT_A_LITERAL = compute();`;
    expect(extractInternalFileConstants(compile(src).sourceFile)).toEqual(["HIDDEN"]);
  });
});

describe("extractFileConstantReceipts", () => {
  it("maps each receipted exported literal const to its reason", () => {
    const src = `/** @noRailsEquivalent PERMANENT */ export const TAGGED = 1;
      export const BARE = 2;
      /** @noRailsEquivalent PERMANENT */ export const NOT_A_LITERAL = compute();`;
    expect(extractFileConstantReceipts(compile(src).sourceFile)).toEqual({ TAGGED: "PERMANENT" });
  });
});

describe("extractConstReceipts", () => {
  it("reads the tags of every exported const, harvested or not", () => {
    const src = `/** @noRailsEquivalent PERMANENT */ export const TAGGED = compute();
      /** @noRailsEquivalent PERMANENT */ export const data = { a: 1 };
      /** @internal */ export const HIDDEN = compute();
      /** @noRailsEquivalent PERMANENT */ const LOCAL = 1;`;
    expect(extractConstReceipts(compile(src).sourceFile)).toEqual({
      TAGGED: ["noRailsEquivalent"],
      data: ["noRailsEquivalent"],
    });
  });
});

describe("resolveRelModule", () => {
  it("resolves a sibling .js import", () => {
    expect(resolveRelModule("migration.ts", "./migration-errors.js")).toBe("migration-errors.ts");
  });

  it("resolves an upward (..) specifier", () => {
    expect(resolveRelModule("connection-adapters/mysql2-adapter.ts", "../adapter.js")).toBe(
      "adapter.ts",
    );
  });

  it("resolves a nested specifier across subfolders", () => {
    expect(
      resolveRelModule(
        "adapters/abstract-mysql-adapter/test-helper.ts",
        "../../connection-adapters/mysql2-adapter.js",
      ),
    ).toBe("connection-adapters/mysql2-adapter.ts");
  });

  it("strips both .js and .ts extensions", () => {
    expect(resolveRelModule("a.ts", "./b.js")).toBe("b.ts");
    expect(resolveRelModule("a.ts", "./b.ts")).toBe("b.ts");
  });

  it("returns null for package / absolute specifiers", () => {
    expect(resolveRelModule("a.ts", "typescript")).toBeNull();
    expect(resolveRelModule("a.ts", "@blazetrails/activesupport")).toBeNull();
    expect(resolveRelModule("a.ts", "node:fs")).toBeNull();
  });

  it("emits POSIX-style separators", () => {
    // relPath is POSIX-normalized at the caller (in extract-ts-api.ts
    // where it's built via `path.relative(...).replace(/\\/g, "/")`),
    // so resolveRelModule's contract is POSIX-in, POSIX-out. This
    // test pins the output format so the caller's keys match what
    // resolveRelModule produces.
    const result = resolveRelModule("dir/sub/file.ts", "./sibling.js");
    expect(result).toBe("dir/sub/sibling.ts");
    expect(result).not.toContain("\\");
  });
});

function helpersFromSource(source: string): MethodInfo[] {
  const sourceFile = ts.createSourceFile("virtual.ts", source, ts.ScriptTarget.Latest, true);
  const out: MethodInfo[] = [];
  ts.forEachChild(sourceFile, (node) => {
    if (
      (ts.isFunctionDeclaration(node) || ts.isVariableStatement(node)) &&
      !ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      for (const h of extractFileLocalHelpers(node, "virtual.ts")) out.push(h);
    }
  });
  return out;
}

describe("extractFileLocalHelpers", () => {
  it("captures non-exported function declarations as internal/private", () => {
    const helpers = helpersFromSource(`
      function invertPredicate(node) { return node; }
      function exceptPredicates(cols) { return cols; }
      export function predicatesWithWrappedSqlLiterals(p) { return p; }
    `);
    const names = helpers.map((h) => h.name);
    expect(names).toEqual(["invertPredicate", "exceptPredicates"]);
    for (const h of helpers) {
      expect(h.visibility).toBe("private");
      expect(h.internal).toBe(true);
      expect(h.isStatic).toBe(false);
    }
  });

  it("captures non-exported arrow and function-expression consts", () => {
    const helpers = helpersFromSource(`
      const arrowHelper = (x) => x;
      const fnHelper = function (a, b) { return a + b; };
      const notAFunction = 42;
      export const exportedArrow = (x) => x;
    `);
    const names = helpers.map((h) => h.name);
    expect(names).toEqual(["arrowHelper", "fnHelper"]);
    expect(helpers[0].params.map((p) => p.name)).toEqual(["x"]);
    expect(helpers[1].params.map((p) => p.name)).toEqual(["a", "b"]);
    for (const h of helpers) expect(h.internal).toBe(true);
  });

  it("ignores exported declarations and non-function consts", () => {
    const helpers = helpersFromSource(`
      export function shouldSkip() {}
      export const alsoSkip = () => {};
      const literal = "string";
      const obj = { x: 1 };
    `);
    expect(helpers).toEqual([]);
  });

  it("skips NotImplementedError stubs (function decls and arrow consts)", () => {
    const helpers = helpersFromSource(`
      function realHelper(x) { return x; }
      function stubFn(a, b) {
        throw new NotImplementedError("not implemented");
      }
      const stubArrow = (x) => { throw new NotImplementedError("nope"); };
      const realArrow = (x) => x + 1;
    `);
    expect(helpers.map((h) => h.name)).toEqual(["realHelper", "realArrow"]);
  });

  it("records line numbers for traceback", () => {
    const helpers = helpersFromSource(`function first() {}\nfunction second() {}\n`);
    expect(helpers[0].line).toBe(1);
    expect(helpers[1].line).toBe(2);
  });
});

describe("extractClass — constructor parameter properties", () => {
  it("records a parameter property as a member of the class", () => {
    const info = extractFromSource(`
      export class Foo {
        constructor(
          readonly tableName: string,
          public expression: string,
          options: object,
        ) {}
      }
    `);
    const names = info.instanceMethods.map((m) => m.name);
    expect(names).toContain("tableName");
    expect(names).toContain("expression");
    expect(names).not.toContain("options");
    const tableName = info.instanceMethods.find((m) => m.name === "tableName")!;
    expect(tableName.visibility).toBe("public");
    expect(tableName.params).toEqual([]);
    expect(tableName.internal).toBeUndefined();
  });

  it("tags a `private` / `protected` parameter property with its visibility", () => {
    const info = extractFromSource(`
      export class Foo {
        constructor(
          private conn: object,
          protected owner: object,
        ) {}
      }
    `);
    const conn = info.instanceMethods.find((m) => m.name === "conn")!;
    expect(conn.visibility).toBe("private");
    expect(conn.internal).toBe(true);
    const owner = info.instanceMethods.find((m) => m.name === "owner")!;
    expect(owner.visibility).toBe("protected");
    expect(owner.internal).toBe(true);
  });
});

describe("extractClass — internal tagging", () => {
  it("emits public members without the internal flag", () => {
    const info = extractFromSource(`
      export class Foo {
        pubMethod() {}
        get pubGetter() { return 1; }
        pubProp = 1;
      }
    `);
    const pub = info.instanceMethods.find((m) => m.name === "pubMethod")!;
    expect(pub.visibility).toBe("public");
    expect(pub.internal).toBeUndefined();
    expect(info.instanceMethods.find((m) => m.name === "pubGetter")!.internal).toBeUndefined();
    expect(info.instanceMethods.find((m) => m.name === "pubProp")!.internal).toBeUndefined();
  });

  it("tags `private` and `protected` members with internal: true and matching visibility", () => {
    const info = extractFromSource(`
      export class Foo {
        private privMethod() {}
        protected protMethod() {}
        private privProp = 1;
      }
    `);
    const priv = info.instanceMethods.find((m) => m.name === "privMethod")!;
    expect(priv.visibility).toBe("private");
    expect(priv.internal).toBe(true);

    const prot = info.instanceMethods.find((m) => m.name === "protMethod")!;
    expect(prot.visibility).toBe("protected");
    expect(prot.internal).toBe(true);

    expect(info.instanceMethods.find((m) => m.name === "privProp")!.internal).toBe(true);
  });

  it("tags `#privateIdentifier` members as internal", () => {
    const info = extractFromSource(`
      export class Foo {
        #hidden() {}
        #field = 1;
      }
    `);
    const hidden = info.instanceMethods.find((m) => m.name === "hidden")!;
    expect(hidden.visibility).toBe("private");
    expect(hidden.internal).toBe(true);
    expect(info.instanceMethods.find((m) => m.name === "#field")!.internal).toBe(true);
  });

  it("credits a `#name` method, and a call to it, under the bare name", () => {
    const info = extractFromSource(`
      export class Foo {
        scope() {
          return this.#addConstraints();
        }
        #addConstraints() {}
        #block = () => {};
        run() {
          return this.#block();
        }
      }
    `);
    expect(info.instanceMethods.find((m) => m.name === "addConstraints")!.visibility).toBe(
      "private",
    );
    expect(info.instanceMethods.find((m) => m.name === "scope")!.calls).toContain("addConstraints");
    expect(info.instanceMethods.find((m) => m.name === "#block")).toBeDefined();
    expect(info.instanceMethods.find((m) => m.name === "run")!.calls).toContain("block");
  });

  it("tags static private members and keeps them on classMethods", () => {
    const info = extractFromSource(`
      export class Foo {
        static pubStatic() {}
        private static privStatic() {}
      }
    `);
    expect(info.classMethods.find((m) => m.name === "pubStatic")!.internal).toBeUndefined();
    const ps = info.classMethods.find((m) => m.name === "privStatic")!;
    expect(ps.visibility).toBe("private");
    expect(ps.internal).toBe(true);
  });
});

/**
 * Multi-file virtual-program harness: spin up a TypeScript program from
 * an in-memory map of `path → source`, then run `extractFromProgram`
 * against it. Lets us exercise the include() detection pass which
 * needs program-wide TypeChecker state across multiple files.
 */
function extractFromFiles(srcDir: string, files: Record<string, string>): PackageInfo {
  // Stub the packages whose `include` / `extend` the detection reads, so its
  // bare-specifier check succeeds in the virtual program.
  const ASC_PATH = "/_node_modules/@blazetrails/activesupport.ts";
  const STUBS: Record<string, string> = {
    "@blazetrails/activesupport": ASC_PATH,
    "@blazetrails/ruby-compat": "/_node_modules/@blazetrails/ruby-compat/index.ts",
    "@blazetrails/ruby-compat/enumerable":
      "/_node_modules/@blazetrails/ruby-compat/enumerable.d.ts",
    "@blazetrails/ruby-compat/include": "/_node_modules/@blazetrails/ruby-compat/include.ts",
    signpost: "/node_modules/signpost/index.d.ts",
  };
  const MIXINS = `export function include(klass: any, mod: any): void {}
export function extend(klass: any, mod: any): void {}`;
  const all: Record<string, string> = {
    [STUBS["@blazetrails/ruby-compat"]]:
      `${MIXINS}\nexport { AsyncEnumerable } from "@blazetrails/ruby-compat/enumerable";`,
    [STUBS["@blazetrails/ruby-compat/enumerable"]]:
      `export declare const AsyncEnumerable: { toA(): Promise<unknown[]> };`,
    [STUBS["@blazetrails/ruby-compat/include"]]: MIXINS,
    [STUBS.signpost]: `export declare class Signpost {
  point(progname?: string, block?: () => string): boolean;
  aim(target: string | undefined, block: () => string): boolean;
}`,
    [ASC_PATH]: `export function include(klass: any, mod: any): void {}
export function extend(klass: any, mod: any): void {}
export function classAttribute(this: any, ...attrs: any[]): void {}`,
  };
  for (const [rel, text] of Object.entries(files)) all[`${srcDir}/${rel}`] = text;

  const fileNames = Object.keys(files).map((p) => `${srcDir}/${p}`);
  const host: ts.CompilerHost = {
    getSourceFile: (name) =>
      all[name] != null
        ? ts.createSourceFile(name, all[name], ts.ScriptTarget.Latest, true)
        : undefined,
    getDefaultLibFileName: () => "lib.d.ts",
    writeFile: () => undefined,
    getCurrentDirectory: () => "/",
    getCanonicalFileName: (n) => n,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: (name) => name in all,
    readFile: (name) => all[name],
    resolveModuleNames: (moduleNames, containingFile) =>
      moduleNames.map((m) => {
        if (Object.hasOwn(STUBS, m)) {
          const extension = STUBS[m].endsWith(".d.ts") ? ts.Extension.Dts : ts.Extension.Ts;
          return { resolvedFileName: STUBS[m], extension };
        }
        if (m.startsWith("./") || m.startsWith("../")) {
          const dir = path.posix.dirname(containingFile);
          const noExt = m.replace(/\.js$/, "");
          const candidate = path.posix.normalize(`${dir}/${noExt}.ts`);
          if (candidate in all) return { resolvedFileName: candidate, extension: ts.Extension.Ts };
        }
        return undefined;
      }),
  };
  const program = ts.createProgram(
    fileNames,
    { noLib: true, target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext },
    host,
  );
  return extractFromProgram(program, srcDir);
}

describe("extractFromProgram — @internal on a statement that seats a member", () => {
  it("reads the tag on the seat, whatever the function it seats says", () => {
    const { modules } = extractFromFiles("/p", {
      "core.ts": `
        function lease(): void {}
        function guard(): void {}
        export const Core = {
          /** @internal */
          lease,
          /** @internal */
          held: guard,
          open: guard,
        };
        export namespace Pool {
          /** @internal */
          export function build(): void {}
          export function shown(): void {}
        }
      `,
    });
    const internals = Object.values(modules)
      .flatMap((mod) => [...mod.instanceMethods, ...mod.classMethods])
      .filter((method) => method.internal === true)
      .map((method) => method.name);
    expect([...new Set(internals)].sort()).toEqual(["build", "held", "lease"]);
  });
});

describe("extractFromProgram — an unexported function's public seat", () => {
  it("marks what the public section or a plain object literal names, and no other", () => {
    const { fileFunctions } = extractFromFiles("/p", {
      "core.ts": `
        function lease(): void {}
        function guard(): void {}
        function build(): void {}
        function dump(): void {}
        function loose(): void {}
        const Guards = { guard };
        const table = { loose };
        const ClassMethods = { load: dump };
        export const Core = defineModule({ lease }, Guards, { build });
      `,
    });
    const seats = fileFunctions!["core.ts"].filter((fn) => fn.publicSeat).map((fn) => fn.name);
    expect(seats).toEqual(["lease", "dump"]);
  });
});

describe("extractFromProgram — include() detection", () => {
  it("counts a plain module's members in the module's file, not the includer's", () => {
    const info = extractFromFiles("/p", {
      "autosave.ts": `
        export const Autosave = {
          /** @internal */
          saveBelongsTo(): void {},
        };
      `,
      "persistence.ts": `
        /** @internal */
        export function createOrUpdate(): void {}
        export const Persistence = { createOrUpdate };
      `,
      "base.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Autosave } from "./autosave.js";
        import { Persistence } from "./persistence.js";
        export class Base {}
        include(Base, Autosave);
        include(Base, Persistence);
      `,
    });
    const classes = Object.values(info.classes);
    const modules = Object.values(info.modules);
    const internal = (file: string): number =>
      countTsInternalNames(file, classes, modules, info.fileFunctions?.[file], []);
    expect(classOf(info, "Base").instanceMethods.map((m) => [m.name, m.declaredIn])).toEqual([
      ["saveBelongsTo", "autosave.ts"],
      ["createOrUpdate", "persistence.ts"],
    ]);
    expect([internal("base.ts"), internal("autosave.ts"), internal("persistence.ts")]).toEqual([
      0, 1, 1,
    ]);
  });

  it("credits an `included do` hook's attribute macro and `helper do` defs to the module", () => {
    const info = extractFromFiles("/p", {
      "translation-helper.ts": `
        import { classAttribute } from "@blazetrails/activesupport";
        export const TranslationHelper = { translate() {} } as { translate(): void };
        (TranslationHelper as any).included(null, function (this: any) {
          classAttribute.call(this, "debugMissingTranslation");
          this.helper((helper: object) => {
            Object.assign(helper, { isProtectAgainstForgery(): boolean { return false; } });
          });
        });
      `,
    });
    const mod = info.modules["translation-helper.ts:TranslationHelper"];
    expect(mod.instanceMethods.map((m) => m.name)).toEqual(
      expect.arrayContaining(["debugMissingTranslation", "isProtectAgainstForgery"]),
    );
  });

  it("records `export const X = { ... }` as a module with method names", () => {
    const info = extractFromFiles("/p", {
      "predications.ts": `
        export const Predications = {
          eq() {},
          gt: function () {},
          lt: () => {},
        };
      `,
    });
    const mod = info.modules["predications.ts:Predications"];
    expect(mod).toBeDefined();
    expect(mod.instanceMethods.map((m) => m.name).sort()).toEqual(["eq", "gt", "lt"]);
    expect(mod.objectLiteral).toBe(true);
  });

  it("marks only the literal's members where an object literal merges with an interface", () => {
    const info = extractFromFiles("/p", {
      "optimistic.ts": `
        export interface Optimistic { readonly lockOptimistically: boolean }
        export const Optimistic = {
          lockingEnabled(): boolean { return true; },
        };
      `,
    });
    const mod = info.modules["optimistic.ts:Optimistic"];
    expect(mod.objectLiteral).toBeUndefined();
    expect(mod.instanceMethods.map((m) => [m.name, m.objectLiteralMember])).toEqual([
      ["lockingEnabled", true],
      ["lockOptimistically", undefined],
    ]);
  });

  it("records a Concern's classMethods block as its nested ClassMethods module", () => {
    // activerecord/lib/active_record/encryption/extended_deterministic_queries.rb's
    // CoreQueries::ClassMethods; actiontext/lib/action_text/rendering.rb's class_methods.
    const info = extractFromFiles("/p", {
      "rendering.ts": `
        declare const Concern: { classMethods(block: (mod: Record<string, unknown>) => void): void };
        export const Rendering = {} as typeof Concern;
        export function findBy(...args: unknown[]): unknown { return args; }
        declare function delegate(this: object, ...methods: unknown[]): string[];
        const other = {};
        Rendering.classMethods((mod) => {
          mod.findBy = findBy;
          mod.withRenderer = function (renderer: unknown, block: () => unknown) { return block(); };
          delegate.call(mod, "registerType", { to: "messagePackFactory" });
          delegate.call(other, "elsewhere", { to: "messagePackFactory" });
          [].forEach(() => { mod.nested = findBy; });
        });
      `,
    });
    const mod = info.modules["rendering.ts:Rendering.ClassMethods"];
    expect(mod.name).toBe("ClassMethods");
    expect(mod.instanceMethods.map((m) => [m.name, m.bodyless === true])).toEqual([
      ["findBy", true],
      ["withRenderer", false],
      ["registerType", false],
    ]);
    expect(mod.instanceMethods[1].params.map((p) => p.name)).toEqual(["renderer", "block"]);
  });

  it("credits a top-level delegate on a type-asserted plain-object module", () => {
    const info = extractFromFiles("/p", {
      "solid-queue.ts": `
        declare function delegate(this: object, ...methods: unknown[]): string[];
        export const SolidQueue = {
          isSupervisor(): boolean { return false; },
        } as { isSupervisor(): boolean; onStart?: unknown };
        delegate.call(SolidQueue, "onStart", "onStop", { to: "Supervisor" });
      `,
    });
    const methods = info.modules["solid-queue.ts:SolidQueue"].instanceMethods;
    expect(methods.map((m) => m.name)).toEqual(["isSupervisor", "onStart", "onStop"]);
  });

  it("credits a top-level delegateMissingTo with respondToMissing and methodMissing", () => {
    const info = extractFromFiles("/p", {
      "one.ts": `
        declare function delegateMissingTo(this: object, target: string, options?: object): void;
        export class One {
          get attachment(): unknown { return null; }
        }
        delegateMissingTo.call(One, "attachment", { allowNil: true });
      `,
    });
    const methods = info.classes["one.ts:One"].instanceMethods.map((m) => m.name);
    expect(methods.sort()).toEqual(["attachment", "methodMissing", "respondToMissing"]);
    const params = (name: string) =>
      info.classes["one.ts:One"].instanceMethods
        .find((m) => m.name === name)
        ?.params.map((p) => `${p.name}: ${p.kind}`);
    expect(params("methodMissing")).toEqual(["method: required", "args: rest"]);
    expect(params("respondToMissing")).toEqual(["name: required", "includePrivate: optional"]);
  });

  it("does not record a SCREAMING_SNAKE method-table constant as a module", () => {
    // `ActiveSupport::Deprecation::DEFAULT_BEHAVIORS`
    // (deprecation/behaviors.rb:13-63) is a Ruby Hash, not a module. Counting
    // its `raise:` key as a ported member makes `isPortedWithArgs("raise")`
    // true package-wide and reds every Rails `raise` in the package.
    const info = extractFromFiles("/p", {
      "deprecation.ts": `
        export const DEFAULT_BEHAVIORS = {
          raise: (message: string, callstack: unknown[]) => {},
          silence: () => {},
        };
      `,
    });
    expect(info.modules["deprecation.ts:DEFAULT_BEHAVIORS"]).toBeUndefined();
  });

  it("captures shorthand-property and callable-RHS object members", () => {
    // Mirrors packages/activerecord/lib/locking/pessimistic.ts — bug
    // flagged in PR #961 review.
    const info = extractFromFiles("/p", {
      "pessimistic.ts": `
        export function lockBang(): void {}
        export function withLock(): void {}
        function _readForValidation(): string { return ""; }
        export const InstanceMethods = {
          lockBang,
          withLock,
          readAttributeForValidation: _readForValidation,
        };
      `,
    });
    const mod = info.modules["pessimistic.ts:InstanceMethods"];
    expect(mod.instanceMethods.map((m) => m.name).sort()).toEqual([
      "lockBang",
      "readAttributeForValidation",
      "withLock",
    ]);
  });

  it("pushes a bare-identifier mod arg onto host.extends", () => {
    const info = extractFromFiles("/p", {
      "math.ts": `export const Math = { add() {}, mul() {} };`,
      "node.ts": `
        export class Node {}
      `,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Node } from "./node.js";
        import { Math } from "./math.js";
        include(Node, Math);
      `,
    });
    expect(info.classes["node.ts:Node"].extends).toContain("Math");
  });

  it("harvests every section of a defineModule() mixin onto the host", () => {
    const info = extractFromFiles("/p", {
      "relation.ts": `export class Relation {}`,
      "relation/query-methods.ts": `
        export function where() {}
        export function buildWhereClause() {}
        export function arelColumns() {}
        export function buildArel() {}
        export const QueryMethodsPublicInstanceMethods = { where } as const;
        export const QueryMethodsProtectedInstanceMethods = {
          buildWhereClause,
          buildHavingClause: buildWhereClause,
          arelColumns,
        } as const;
        export const QueryMethodsPrivateInstanceMethods = { buildArel } as const;
        export const QueryMethods = defineModule(
          QueryMethodsPublicInstanceMethods,
          QueryMethodsProtectedInstanceMethods,
          QueryMethodsPrivateInstanceMethods,
        );
      `,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Relation } from "./relation.js";
        import { QueryMethods } from "./relation/query-methods.js";
        include(Relation, QueryMethods);
      `,
    });
    const host = info.classes["relation.ts:Relation"];
    expect(host.instanceMethods.map((m) => m.name).sort()).toEqual([
      "arelColumns",
      "buildArel",
      "buildHavingClause",
      "buildWhereClause",
      "where",
    ]);
  });

  it("harvests a defineModule() mixin given only its public section", () => {
    const info = extractFromFiles("/p", {
      "relation.ts": `export class Relation {}`,
      "relation/spawn-methods.ts": `
        export function spawn() {}
        export const SpawnMethodsPublicInstanceMethods = { spawn } as const;
        export const SpawnMethods = defineModule(SpawnMethodsPublicInstanceMethods);
      `,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Relation } from "./relation.js";
        import { SpawnMethods } from "./relation/spawn-methods.js";
        include(Relation, SpawnMethods);
      `,
    });
    expect(info.classes["relation.ts:Relation"].instanceMethods.map((m) => m.name)).toEqual([
      "spawn",
    ]);
  });

  it("harvests an inline object-literal section of a defineModule() mixin", () => {
    const info = extractFromFiles("/p", {
      "relation.ts": `export class Relation {}`,
      "mod.ts": `export const Mod = defineModule({ pub() {} }, undefined, { priv() {} });`,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Relation } from "./relation.js";
        import { Mod } from "./mod.js";
        include(Relation, Mod);
      `,
    });
    expect(info.classes["relation.ts:Relation"].instanceMethods.map((m) => m.name).sort()).toEqual([
      "priv",
      "pub",
    ]);
  });

  it("records the mod's declaration file on host.extendsFiles", () => {
    // Two modules share the short name `SchemaStatements` (abstract/ and
    // postgresql/); only the declaration file separates them, so the edge
    // carries it for the consumer that resolves the parent.
    const info = extractFromFiles("/p", {
      "abstract/schema-statements.ts": `export const SchemaStatements = { addColumn() {} };`,
      "postgresql/schema-statements-class.ts": `export const SchemaStatements = { quoteSchemaName() {} };`,
      "postgresql-adapter.ts": `export class PostgreSQLAdapter {}`,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { PostgreSQLAdapter } from "./postgresql-adapter.js";
        import { SchemaStatements } from "./postgresql/schema-statements-class.js";
        include(PostgreSQLAdapter, SchemaStatements);
      `,
    });
    const host = info.classes["postgresql-adapter.ts:PostgreSQLAdapter"];
    expect(host.extends).toContain("SchemaStatements");
    expect(host.extendsFiles?.["SchemaStatements"]).toBe("postgresql/schema-statements-class.ts");
  });

  it("records the superclass's declaration file on superclassFile", () => {
    // Same collision as extendsFiles, on the `extends` heritage clause: two
    // classes named `SchemaStatements`, and the subclass's own path is no help
    // in telling them apart.
    const info = extractFromFiles("/p", {
      "abstract/schema-statements.ts": `export class SchemaStatements { addColumn(): void {} }`,
      "sqlite3/schema-statements.ts": `export class SchemaStatements { renameColumn(): void {} }`,
      "sqlite3/adapter.ts": `
        import { SchemaStatements } from "./schema-statements.js";
        export class SQLite3Adapter extends SchemaStatements {}
      `,
    });
    const cls = info.classes["sqlite3/adapter.ts:SQLite3Adapter"];
    expect(cls.superclass).toBe("SchemaStatements");
    expect(cls.superclassFile).toBe("sqlite3/schema-statements.ts");
  });

  it("records extendsFiles for an interface's extends clause", () => {
    const info = extractFromFiles("/p", {
      "abstract/quoting.ts": `export interface Quoting { quoteColumnName(n: string): string }`,
      "sqlite3/quoting.ts": `export interface Quoting { quotedBinary(v: string): string }`,
      "sqlite3/adapter.ts": `
        import type { Quoting } from "./quoting.js";
        export interface SQLite3Adapter extends Quoting {}
      `,
    });
    const iface = info.modules["sqlite3/adapter.ts:SQLite3Adapter"];
    expect(iface.extends).toContain("Quoting");
    expect(iface.extendsFiles?.["Quoting"]).toBe("sqlite3/quoting.ts");
  });

  it("reads the superclass through a parenthesized `as` cast", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `export class Base {}`,
      "derived.ts": `
        import { Base } from "./base.js";
        export class Derived extends (Base as new (precision?: number) => Base) {}
      `,
    });
    const cls = info.classes["derived.ts:Derived"];
    expect(cls.superclass).toBe("Base");
    expect(cls.superclassFile).toBe("base.ts");
  });

  it("omits superclassFile when the extends clause has no resolvable declaration", () => {
    // A mixin-factory call (`extends Mixin(Base)`) has no symbol to locate, and
    // a superclass imported from another package declares outside `srcDir`.
    // Both fall back to the proximity heuristic rather than recording a file.
    const info = extractFromFiles("/p", {
      "mixin.ts": `export function Mixin(b: any): any { return b; }`,
      "base.ts": `export class Base {}`,
      "derived.ts": `
        import { Mixin } from "./mixin.js";
        import { Base } from "./base.js";
        export class Derived extends Mixin(Base) {}
      `,
      "external.ts": `
        import { Model } from "@blazetrails/activemodel";
        export class Record extends Model {}
      `,
    });
    expect(info.classes["derived.ts:Derived"].superclassFile).toBeUndefined();
    expect(info.classes["external.ts:Record"].superclassFile).toBeUndefined();
  });

  it("follows import aliases (`Math as MathMixin`) to the original module name", () => {
    const info = extractFromFiles("/p", {
      "math.ts": `export const Math = { add() {} };`,
      "node.ts": `export class Node {}`,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Node } from "./node.js";
        import { Math as MathMixin } from "./math.js";
        include(Node, MathMixin);
      `,
    });
    expect(info.classes["node.ts:Node"].extends).toContain("Math");
  });

  it("resolves property-access mod arg by harvesting the declaration's methods directly", () => {
    // Mirrors `include(Base, LockingPessimistic.InstanceMethods)`. The
    // bare name "InstanceMethods" collides across files, so methods
    // must be pushed onto the host directly rather than via name lookup.
    const info = extractFromFiles("/p", {
      "pessimistic.ts": `
        export function lockBang(): void {}
        export const InstanceMethods = { lockBang };
      `,
      "base.ts": `export class Base {}`,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import * as LockingPessimistic from "./pessimistic.js";
        import { Base } from "./base.js";
        include(Base, LockingPessimistic.InstanceMethods);
      `,
    });
    const base = info.classes["base.ts:Base"];
    expect(base.instanceMethods.map((m) => m.name)).toContain("lockBang");
    // Should NOT push "InstanceMethods" onto extends — that's the
    // collision-prone path the fix avoids.
    expect(base.extends).not.toContain("InstanceMethods");
  });

  it("pushes inline object-literal mod methods directly onto the host", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `export class Base {}`,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Base } from "./base.js";
        include(Base, { foo() {}, bar: () => {}, baz: function () {} });
      `,
    });
    expect(info.classes["base.ts:Base"].instanceMethods.map((m) => m.name).sort()).toEqual([
      "bar",
      "baz",
      "foo",
    ]);
  });

  it("ignores `include()` calls when the file doesn't import from @blazetrails/activesupport", () => {
    // A local `include` function with the same name shouldn't be
    // confused for the activesupport mixin — the detection pass keys
    // off the import specifier.
    const info = extractFromFiles("/p", {
      "node.ts": `export class Node {}`,
      "math.ts": `export const Math = { add() {} };`,
      "wire.ts": `
        import { Node } from "./node.js";
        import { Math } from "./math.js";
        function include(a: any, b: any) {}
        include(Node, Math);
      `,
    });
    expect(info.classes["node.ts:Node"].extends).not.toContain("Math");
  });

  it("dedupes repeated include() calls for the same (host, mod) pair", () => {
    const info = extractFromFiles("/p", {
      "node.ts": `export class Node {}`,
      "math.ts": `export const Math = { add() {} };`,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Node } from "./node.js";
        import { Math } from "./math.js";
        include(Node, Math);
        include(Node, Math);
      `,
    });
    const ext = info.classes["node.ts:Node"].extends.filter((e) => e === "Math");
    expect(ext).toHaveLength(1);
  });

  it("detects include() calls nested inside a module-level helper function", () => {
    // An include() call nested in a function body is not a top-level
    // expression statement but still describes the host's mixin surface.
    const info = extractFromFiles("/p", {
      "math.ts": `export const Math = { add() {}, mul() {} };`,
      "node.ts": `export class Node {}`,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Node } from "./node.js";
        import { Math } from "./math.js";
        let applied = false;
        function ensureMixinsApplied() {
          if (applied) return;
          applied = true;
          include(Node, Math);
        }
        ensureMixinsApplied();
      `,
    });
    expect(info.classes["node.ts:Node"].extends).toContain("Math");
  });

  it("resolves a const-cast host (`const _X = X as unknown as new (...) => X`)", () => {
    // Mirrors arel/index.ts post-#814.
    const info = extractFromFiles("/p", {
      "predications.ts": `export const Predications = { eq() {} };`,
      "node-expression.ts": `export class NodeExpression {}`,
      "wire.ts": `
        import { include } from "@blazetrails/activesupport";
        import { NodeExpression } from "./node-expression.js";
        import { Predications } from "./predications.js";
        const _NodeExpression = NodeExpression as unknown as new (...args: any[]) => NodeExpression;
        include(_NodeExpression, Predications);
      `,
    });
    expect(info.classes["node-expression.ts:NodeExpression"].extends).toContain("Predications");
  });
});

describe("extractFromProgram — where include() and extend() come from", () => {
  const shelf = (imported: string, call = "include(Shelf, Enumerable); extend(Shelf, Lookup);") =>
    classOf(
      extractFromFiles("/p", {
        "local.ts": `
          export function include(klass: any, mod: any): void {}
          export function extend(klass: any, mod: any): void {}
        `,
        "shelf.ts": `
          ${imported}
          export const Enumerable = { isAny(): boolean { return true; } };
          export const Lookup = { locate(): void {} };
          export class Shelf {}
          ${call}
        `,
      }),
      "Shelf",
    );

  it.each([
    "@blazetrails/activesupport",
    "@blazetrails/ruby-compat",
    "@blazetrails/ruby-compat/include",
  ])("records both when they are imported from %s", (specifier) => {
    const klass = shelf(`import { extend, include } from "${specifier}";`);
    expect(klass.instanceMethods.map((m) => m.name)).toEqual(["isAny"]);
    expect(klass.extends).toEqual(["Enumerable", "Lookup"]);
  });

  it("follows an import alias", () => {
    const klass = shelf(
      `import { include as includeMixin } from "@blazetrails/ruby-compat/include";`,
      "includeMixin(Shelf, Enumerable);",
    );
    expect(klass.instanceMethods.map((m) => m.name)).toEqual(["isAny"]);
  });

  it.each([
    `import { AsyncEnumerable, include } from "@blazetrails/ruby-compat";`,
    `import { include } from "@blazetrails/ruby-compat/include";
     import { AsyncEnumerable } from "@blazetrails/ruby-compat/enumerable";`,
    `import { include } from "@blazetrails/activesupport";
     import { AsyncEnumerable } from "@blazetrails/ruby-compat/enumerable";`,
  ])("records ruby-compat's own module under its exported name: %s", (imported) => {
    expect(shelf(imported, "include(Shelf, AsyncEnumerable);").extends).toEqual([
      "AsyncEnumerable",
    ]);
    const renamed = imported
      .replace("AsyncEnumerable", "AsyncEnumerable as Awaited")
      .replace(/\binclude\b(?= \})/, "include as mixin");
    expect(shelf(renamed, "mixin(Shelf, Awaited);").extends).toEqual(["AsyncEnumerable"]);
  });

  it.each([
    `import { extend, include } from "./local.js";`,
    `declare const include: any, extend: any;`,
  ])("leaves a function of that name from anywhere else unread: %s", (declared) => {
    const klass = shelf(declared);
    expect(klass.instanceMethods).toEqual([]);
    expect(klass.extends).toEqual([]);
  });
});

describe("extractFromProgram — a mixed-in member of an interface", () => {
  it("carries the parameters of the method it is read from, of the widest overload", () => {
    const info = extractFromFiles("/p", {
      "drawer.ts": `
        type Bound<M> = {
          [K in keyof M]: M[K] extends (this: never, ...args: infer A) => infer R ? (...args: A) => R : never;
        };
        export const Labels = { label(this: object, text: string): void {} };
        export class Slots {
          slot(name: string): void;
          slot(name: string, block: () => void): void;
          slot(name: string, block?: () => void): void {}
        }
        export interface Drawer extends Bound<typeof Labels>, Slots {}
      `,
    });
    const members = info.modules["drawer.ts:Drawer"].instanceMethods;
    expect(members.map((m) => [m.name, m.params.map((p) => p.name)])).toEqual([
      ["label", ["this", "text"]],
      ["slot", ["name", "block"]],
    ]);
  });
});

describe("extractFromProgram — a call into an installed package", () => {
  const sites = (body: string) =>
    classOf(
      extractFromFiles("/p", {
        "hiker.ts": `
          import { Signpost } from "signpost";
          class Compass { point(progname?: string, block?: () => string): void {} }
          export class Hiker {
            constructor(private signpost: Signpost, private compass: Compass) {}
            walk() { ${body} }
          }
        `,
      }),
      "Hiker",
    ).instanceMethods.find((m) => m.name === "walk")!.callArgs!;

  it("records the callee's parameters from its .d.ts on a site that pads with a nil", () => {
    const [point, aim] = sites(
      `this.signpost.point(undefined, () => "north"); this.signpost.aim(undefined, () => "north");`,
    );
    expect(point.installedParams?.map((p) => [p.name, p.kind])).toEqual([
      ["progname", "optional"],
      ["block", "optional"],
    ]);
    expect(aim.installedParams?.map((p) => p.kind)).toEqual(["required", "required"]);
  });

  it("records none without a nil, or for a callee of the port's own", () => {
    expect(
      sites(`this.signpost.point("a"); this.compass.point(undefined, () => "north");`).map(
        (s) => s.installedParams,
      ),
    ).toEqual([undefined, undefined]);
  });
});

describe("extractFromProgram — extend() detection", () => {
  it("pushes a bare-identifier class mod onto host.extends", () => {
    const info = extractFromFiles("/p", {
      "querying.ts": `export class Querying { all(): void {} }`,
      "base.ts": `export class Base {}`,
      "wire.ts": `
        import { extend } from "@blazetrails/activesupport";
        import { Base } from "./base.js";
        import { Querying } from "./querying.js";
        extend(Base, Querying);
      `,
    });
    expect(info.classes["base.ts:Base"].extends).toContain("Querying");
  });

  it("follows import aliases (`Querying as QueryingMixin`) to the canonical class name", () => {
    const info = extractFromFiles("/p", {
      "querying.ts": `export class Querying { all(): void {} }`,
      "base.ts": `export class Base {}`,
      "wire.ts": `
        import { extend } from "@blazetrails/activesupport";
        import { Base } from "./base.js";
        import { Querying as QueryingMixin } from "./querying.js";
        extend(Base, QueryingMixin);
      `,
    });
    expect(info.classes["base.ts:Base"].extends).toContain("Querying");
  });

  it("detects extend() calls nested inside a module-level helper function", () => {
    // The extend pass shares the whole-file walk with include(), so a call
    // applied from a deferred-mixin helper (rather than a top-level statement)
    // must still be attributed to the host.
    const info = extractFromFiles("/p", {
      "querying.ts": `export class Querying { all(): void {} }`,
      "base.ts": `export class Base {}`,
      "wire.ts": `
        import { extend } from "@blazetrails/activesupport";
        import { Base } from "./base.js";
        import { Querying } from "./querying.js";
        function ensureMixinsApplied() {
          extend(Base, Querying);
        }
        ensureMixinsApplied();
      `,
    });
    expect(info.classes["base.ts:Base"].extends).toContain("Querying");
  });

  it("resolves property-access mod arg by harvesting the declaration's methods directly", () => {
    const info = extractFromFiles("/p", {
      "translation.ts": `
        export function humanAttributeName(): string { return ""; }
        export const ClassMethods = { humanAttributeName };
      `,
      "base.ts": `export class Base {}`,
      "wire.ts": `
        import { extend } from "@blazetrails/activesupport";
        import * as Translation from "./translation.js";
        import { Base } from "./base.js";
        extend(Base, Translation.ClassMethods);
      `,
    });
    const base = info.classes["base.ts:Base"];
    expect(base.classMethods.map((m) => m.name)).toContain("humanAttributeName");
    expect(base.classMethods.every((m) => m.isStatic === true)).toBe(true);
    expect(base.instanceMethods).toEqual([]);
    expect(base.extends).not.toContain("ClassMethods");
  });

  it("pushes inline object-literal mod methods directly onto the host", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `export class Base {}`,
      "wire.ts": `
        import { extend } from "@blazetrails/activesupport";
        import { Base } from "./base.js";
        extend(Base, { find() {}, findBy: () => {}, where: function () {} });
      `,
    });
    expect(info.classes["base.ts:Base"].classMethods.map((m) => m.name).sort()).toEqual([
      "find",
      "findBy",
      "where",
    ]);
  });

  it("ignores `extend()` calls when the file doesn't import from @blazetrails/activesupport", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `export class Base {}`,
      "querying.ts": `export const Querying = { all() {} };`,
      "wire.ts": `
        import { Base } from "./base.js";
        import { Querying } from "./querying.js";
        function extend(a: any, b: any) {}
        extend(Base, Querying);
      `,
    });
    expect(info.classes["base.ts:Base"].extends).not.toContain("Querying");
  });
});

describe("extractFromProgram — Object.defineProperty wiring", () => {
  it("credits a string-literal defineProperty key to the host class (Pattern A)", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `export class Base {}`,
      "wire.ts": `
        import { Base } from "./base.js";
        import { createRecord } from "./callbacks.js";
        Object.defineProperty(Base.prototype, "createOrUpdate", {
          value: createRecord,
          configurable: true,
          writable: true,
          enumerable: false,
        });
      `,
      "callbacks.ts": `export function createRecord(attribute: string) {}`,
    });
    const methods = info.classes["base.ts:Base"].instanceMethods.map((m) => m.name);
    expect(methods).toContain("createOrUpdate");
    const m = info.classes["base.ts:Base"].instanceMethods.find(
      (x) => x.name === "createOrUpdate",
    )!;
    expect(m.visibility).toBe("private");
    expect(m.internal).toBe(true);
    // The descriptor's `value` alias carries the target's arity — recording it
    // as 0-arg put a bogus [0-0] candidate in the arity pool.
    expect(m.params).toEqual([{ name: "attribute", kind: "required", type: "string" }]);
  });

  it("carries a @noRailsEquivalent receipt on a get/set defineProperty statement", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `
        export class Base {}
        /**
         * @noRailsEquivalent PERMANENT
         */
        Object.defineProperty(Base.prototype, "message", {
          configurable: true,
          get() {
            return "";
          },
          set(value: unknown) {},
        });
      `,
    });
    const members = info.classes["base.ts:Base"].instanceMethods.filter(
      (x) => x.name === "message",
    );
    expect(members.length).toBe(2);
    for (const m of members) expect(m.noRailsEquivalent).toBe("PERMANENT");
  });

  it("credits for-of loop over [name, fn][] array to host class (Pattern B)", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `export class Base {}`,
      "callbacks.ts": `
        export function createOrUpdate() {}
        export function _createRecord(attributeNames: string[]) {}
        export function _updateRecord(attributeNames: string[]) {}
      `,
      "wire.ts": `
        import { Base } from "./base.js";
        import { createOrUpdate, _createRecord, _updateRecord } from "./callbacks.js";
        for (const [name, fn] of [
          ["createOrUpdate", createOrUpdate],
          ["_createRecord", _createRecord],
          ["_updateRecord", _updateRecord],
        ] as const) {
          Object.defineProperty(Base.prototype, name, {
            value: fn,
            configurable: true,
            writable: true,
            enumerable: false,
          });
        }
      `,
    });
    const names = info.classes["base.ts:Base"].instanceMethods.map((m) => m.name);
    expect(names).toContain("createOrUpdate");
    expect(names).toContain("_createRecord");
    expect(names).toContain("_updateRecord");
    for (const name of ["createOrUpdate", "_createRecord", "_updateRecord"]) {
      const m = info.classes["base.ts:Base"].instanceMethods.find((x) => x.name === name)!;
      expect(m.visibility).toBe("private");
      expect(m.internal).toBe(true);
    }
    // Each tuple's own fn supplies the params — not one shared empty list.
    const byName = Object.fromEntries(
      info.classes["base.ts:Base"].instanceMethods.map((m) => [m.name, m.params]),
    );
    expect(byName["createOrUpdate"]).toEqual([]);
    expect(byName["_createRecord"]).toEqual([
      { name: "attributeNames", kind: "required", type: "string[]" },
    ]);
  });

  it("skips for-of loop when descriptor has no `value` key (getter/setter descriptors)", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `export class Base {}`,
      "wire.ts": `
        import { Base } from "./base.js";
        for (const [name, fn] of [["myGetter", () => 42]] as const) {
          Object.defineProperty(Base.prototype, name, {
            get: fn,
            configurable: true,
          });
        }
      `,
    });
    const names = info.classes["base.ts:Base"].instanceMethods.map((m) => m.name);
    expect(names).not.toContain("myGetter");
  });

  it("does not double-add if the method is already on the class", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `export class Base { createOrUpdate() {} }`,
      "callbacks.ts": `export function createOrUpdate() {}`,
      "wire.ts": `
        import { Base } from "./base.js";
        import { createOrUpdate } from "./callbacks.js";
        Object.defineProperty(Base.prototype, "createOrUpdate", {
          value: createOrUpdate,
          configurable: true,
          writable: true,
        });
      `,
    });
    const hits = info.classes["base.ts:Base"].instanceMethods.filter(
      (m) => m.name === "createOrUpdate",
    );
    expect(hits).toHaveLength(1);
  });

  it("credits a module singleton to the file that defines it", () => {
    const info = extractFromFiles("/p", {
      "widget.ts": `
        interface WidgetSingleton { polishAll(times: number): void; waxAll(): void }
        export const Widget = { isShiny() { return true; } } as unknown as WidgetSingleton;
        Object.defineProperty(Widget, "waxAll", { value: (): void => {} });
      `,
      "widget-extras.ts": `
        import { Widget } from "./widget.js";
        Object.defineProperty(Widget, "polishAll", { value: (times: number): void => {} });
      `,
    });
    const { classMethods } = info.modules["widget.ts:Widget"];
    expect(classMethods.map((m) => [m.name, m.file])).toEqual([["waxAll", "widget.ts"]]);
    expect(info.fileFunctions?.["widget-extras.ts"]).toEqual([
      {
        name: "polishAll",
        visibility: "public",
        params: [{ name: "times", kind: "required", type: "number" }],
        line: 3,
        file: "widget-extras.ts",
        isStatic: true,
      },
    ]);
  });

  it("credits no singleton seated from another file on a value that is not a module", () => {
    const info = extractFromFiles("/p", {
      "widget.ts": `export const widget = new Map<string, number>();`,
      "widget-extras.ts": `
        import { widget } from "./widget.js";
        Object.defineProperty(widget, "polishAll", { value: (): void => {} });
      `,
    });
    expect(info.fileFunctions?.["widget-extras.ts"]).toBeUndefined();
  });
});

describe("extractFromProgram — name-list prototype generator", () => {
  it("credits a for-of over a same-file const array assigning onto the prototype", () => {
    const info = extractFromFiles("/p", {
      "recorder.ts": `
        export class CommandRecorder { record(name: string, args: unknown[]) {} }
        const REVERSIBLE_AND_IRREVERSIBLE_METHODS = ["createTable", "addColumn"] as const;
        for (const method of REVERSIBLE_AND_IRREVERSIBLE_METHODS) {
          if (method in CommandRecorder.prototype) continue;
          (CommandRecorder.prototype as unknown as Record<string, unknown>)[method] =
            function (this: CommandRecorder, ...args: unknown[]) {
              return this.record(method, args);
            };
        }
      `,
    });
    const methods = info.classes["recorder.ts:CommandRecorder"].instanceMethods;
    expect(methods.map((m) => m.name)).toEqual(
      expect.arrayContaining(["createTable", "addColumn"]),
    );
    const m = methods.find((x) => x.name === "createTable")!;
    expect(m.visibility).toBe("public");
    expect(m.params).toEqual([
      { name: "this", kind: "required", type: "CommandRecorder" },
      { name: "args", kind: "rest", type: "unknown[]" },
    ]);
  });

  it("credits a for-of over an inline array defining a non-enumerable value on the prototype", () => {
    const info = extractFromFiles("/p", {
      "selector.ts": `
        export class DateTimeSelector {}
        for (const method of ["sec", "min"]) {
          Object.defineProperty(DateTimeSelector.prototype, method, {
            value: function (this: DateTimeSelector): unknown {
              return method;
            },
            writable: true,
            configurable: true,
          });
        }
      `,
    });
    const names = info.classes["selector.ts:DateTimeSelector"].instanceMethods.map((m) => m.name);
    expect(names).toEqual(expect.arrayContaining(["sec", "min"]));
  });

  it("credits nothing when the name list is imported rather than same-file", () => {
    const info = extractFromFiles("/p", {
      "names.ts": `export const NAMES = ["createTable"] as const;`,
      "recorder.ts": `
        import { NAMES } from "./names.js";
        export class CommandRecorder {}
        for (const method of NAMES) {
          (CommandRecorder.prototype as unknown as Record<string, unknown>)[method] = function () {};
        }
      `,
    });
    const names = info.classes["recorder.ts:CommandRecorder"].instanceMethods.map((m) => m.name);
    expect(names).not.toContain("createTable");
  });

  it("credits nothing when the list holds a non-literal element", () => {
    const info = extractFromFiles("/p", {
      "recorder.ts": `
        export class CommandRecorder {}
        const NAME = "createTable";
        const NAMES = [NAME, "addColumn"] as const;
        for (const method of NAMES) {
          (CommandRecorder.prototype as unknown as Record<string, unknown>)[method] = function () {};
        }
      `,
    });
    const names = info.classes["recorder.ts:CommandRecorder"].instanceMethods.map((m) => m.name);
    expect(names).toEqual([]);
  });

  it("credits nothing when the assigned property name is computed", () => {
    const info = extractFromFiles("/p", {
      "recorder.ts": `
        export class CommandRecorder {}
        const NAMES = ["createTable"] as const;
        for (const method of NAMES) {
          (CommandRecorder.prototype as unknown as Record<string, unknown>)[method + "!"] =
            function () {};
        }
      `,
    });
    const names = info.classes["recorder.ts:CommandRecorder"].instanceMethods.map((m) => m.name);
    expect(names).toEqual([]);
  });
});

describe("extractFromProgram — onLoad defineProperty and looped aliases", () => {
  it("credits defineProperty(this.prototype) in an onLoad callback to the enclosing class", () => {
    const info = extractFromFiles("/p", {
      "engine.ts": `
        declare function onLoad(hook: string, fn: (this: any) => void): void;
        export class Engine {
          boot() {
            onLoad("active_storage_blob", function (this: any) {
              Object.defineProperty(this.prototype, "isPreviewableAttachable", {
                value: function (): boolean { return true; },
              });
              /** @internal */
              Object.defineProperty(this.prototype, "hidden", { value: function () {} });
              [1].forEach(function (this: any) {
                Object.defineProperty(this.prototype, "nested", { value: function () {} });
              });
            });
          }
        }
      `,
    });
    const methods = info.classes["engine.ts:Engine"].instanceMethods;
    const credited = methods.find((m) => m.name === "isPreviewableAttachable")!;
    expect(credited.visibility).toBe("public");
    expect(methods.find((m) => m.name === "hidden")?.internal).toBe(true);
    expect(methods.map((m) => m.name)).not.toContain("nested");
  });

  it("credits a looped camelize alias assignment on a plain-object module", () => {
    const info = extractFromFiles("/p", {
      "conversion.ts": `
        declare function camelize(s: string): string;
        export const Conversion = {
          plainTextForBlock(node: unknown): string { return ""; },
        };
        for (const element of ["h1", "p"]) {
          (Conversion as Record<string, unknown>)[\`plainTextFor\${camelize(element)}Node\`] =
            Conversion.plainTextForBlock;
        }
      `,
    });
    const methods = info.modules["conversion.ts:Conversion"].instanceMethods;
    expect(methods.find((m) => m.name === "plainTextForH1Node")?.aliasOf).toBe("plainTextForBlock");
    expect(methods.find((m) => m.name === "plainTextForPNode")?.aliasOf).toBe("plainTextForBlock");
  });
});

describe("extractFromProgram — defineProperty accessor generator", () => {
  const relationFiles = {
    "relation.ts": `
      import { defineValueMethods } from "./query-methods.js";
      export class Relation {
        static readonly MULTI_VALUE_METHODS = ["includes", "order"] as const;
        static readonly SINGLE_VALUE_METHODS = ["limit"] as const;
        static readonly CLAUSE_METHODS = ["where"] as const;
        static readonly VALUE_METHODS = [
          ...Relation.MULTI_VALUE_METHODS,
          ...Relation.SINGLE_VALUE_METHODS,
          ...Relation.CLAUSE_METHODS,
        ];
      }
      defineValueMethods(Relation);
    `,
    "query-methods.ts": `
      export function defineValueMethods(relationClass: any): void {
        for (const name of relationClass.VALUE_METHODS) {
          let methodName: string;
          if (relationClass.MULTI_VALUE_METHODS.includes(name)) {
            methodName = \`\${name}Values\`;
          } else if (relationClass.SINGLE_VALUE_METHODS.includes(name)) {
            methodName = \`\${name}Value\`;
          } else {
            methodName = \`\${name}Clause\`;
          }
          Object.defineProperty(relationClass.prototype, methodName, {
            get(this: any): unknown { return this._values[name]; },
            set(this: any, value: unknown) { this._values[name] = value; },
          });
        }

        Object.defineProperty(relationClass.prototype, "extensions", {
          get(this: any) { return this.extendingValues; },
        });
      }
    `,
  };

  it("credits every generated accessor to the file the generator sits in", () => {
    const info = extractFromFiles("/p", relationFiles);
    const methods = info.fileFunctions!["query-methods.ts"];
    expect(methods.every((m) => m.file === "query-methods.ts")).toBe(true);
    expect(info.classes["relation.ts:Relation"].instanceMethods).toEqual([]);
    const readers = methods.filter((m) => m.writer !== true).map((m) => m.name);
    expect(readers).toEqual(
      expect.arrayContaining([
        "includesValues",
        "orderValues",
        "limitValue",
        "whereClause",
        "extensions",
      ]),
    );
  });

  it("credits the writer half of a get/set pair, and only the reader without a set", () => {
    const info = extractFromFiles("/p", relationFiles);
    const methods = info.fileFunctions!["query-methods.ts"];
    const writers = methods.filter((m) => m.writer === true).map((m) => m.name);
    expect(writers).toEqual(expect.arrayContaining(["includesValues", "limitValue"]));
    // `extensions` is Ruby's `alias extensions extending_values` — a reader alone.
    expect(writers).not.toContain("extensions");
    const writer = methods.find((m) => m.name === "limitValue" && m.writer === true)!;
    expect(writer.params).toEqual([
      { name: "this", kind: "required", type: "any" },
      { name: "value", kind: "required", type: "unknown" },
    ]);
  });

  it("credits nothing when the property name cannot be resolved to literals", () => {
    const info = extractFromFiles("/p", {
      "relation.ts": `
        export class Relation {
          static readonly VALUE_METHODS = ["limit"] as const;
        }
        install(Relation);
        export function install(relationClass: any): void {
          for (const name of relationClass.VALUE_METHODS) {
            const methodName = suffixFor(name);
            Object.defineProperty(relationClass.prototype, methodName, {
              get(this: any) { return null; },
            });
          }
        }
        declare function suffixFor(name: string): string;
      `,
    });
    const names = info.classes["relation.ts:Relation"].instanceMethods.map((m) => m.name);
    expect(names).toEqual([]);
  });

  it("credits every accessor a hash generator installs (Object.entries destructured)", () => {
    const info = extractFromFiles("/p", {
      "properties.ts": `
        export class Properties {
          static readonly DEFAULT_PROPERTIES = {
            encryptedDataKey: "k",
            iv: "iv",
            encoding: "e",
          } as const;
        }
        for (const [name, key] of Object.entries(Properties.DEFAULT_PROPERTIES)) {
          Object.defineProperty(Properties.prototype, name, {
            get(this: any): unknown { return this.get(key); },
            set(this: any, value: unknown) { this.set(key, value); },
          });
        }
      `,
    });
    const methods = info.classes["properties.ts:Properties"].instanceMethods;
    expect(methods.filter((m) => m.writer !== true).map((m) => m.name)).toEqual([
      "encryptedDataKey",
      "iv",
      "encoding",
    ]);
    expect(methods.filter((m) => m.writer === true).map((m) => m.name)).toEqual([
      "encryptedDataKey",
      "iv",
      "encoding",
    ]);
  });

  it("credits nothing when the hash a generator loops over is not a literal", () => {
    const info = extractFromFiles("/p", {
      "properties.ts": `
        import { DEFAULT_PROPERTIES } from "./elsewhere.js";
        export class Properties {}
        for (const [name, key] of Object.entries(DEFAULT_PROPERTIES)) {
          Object.defineProperty(Properties.prototype, name, {
            get(this: any): unknown { return this.get(key); },
          });
        }
      `,
      "elsewhere.ts": `export const DEFAULT_PROPERTIES = { encoding: "e" };`,
    });
    expect(info.classes["properties.ts:Properties"].instanceMethods).toEqual([]);
  });

  it("credits nothing when defineProperty targets a non-prototype receiver", () => {
    const info = extractFromFiles("/p", {
      "relation.ts": `
        export class Relation {
          static readonly VALUE_METHODS = ["limit"] as const;
        }
        for (const name of Relation.VALUE_METHODS) {
          Object.defineProperty(Relation, name, { get(this: any) { return null; } });
        }
      `,
    });
    const names = info.classes["relation.ts:Relation"].instanceMethods.map((m) => m.name);
    expect(names).toEqual([]);
  });

  it("credits a class read off a namespace seat at call time", () => {
    const info = extractFromFiles("/p", {
      "namespaces.ts": `
        import type { Relation } from "./relation.js";
        export const ActiveRecord = {} as { Relation: typeof Relation };
      `,
      "relation.ts": `
        import { ActiveRecord } from "./namespaces.js";
        export class Relation {
          static readonly VALUE_METHODS = ["limit"] as const;
        }
        ActiveRecord.Relation = Relation;
      `,
      "query-methods.ts": `
        import { ActiveRecord } from "./namespaces.js";
        export function install(): void {
          for (const name of ActiveRecord.Relation.VALUE_METHODS) {
            let methodName: string;
            if (ActiveRecord.Relation.VALUE_METHODS.includes(name)) {
              methodName = \`\${name}Value\`;
            } else {
              methodName = \`\${name}Clause\`;
            }
            Object.defineProperty(ActiveRecord.Relation.prototype, methodName, {
              get(this: any): unknown { return null; },
            });
          }
        }
      `,
    });
    const names = info.fileFunctions!["query-methods.ts"].map((m) => m.name);
    expect(names).toEqual(["install", "limitValue"]);
  });

  it("credits every class the generator's call sites pass, each exactly once", () => {
    const info = extractFromFiles("/p", {
      "relation.ts": `
        import { defineValueMethods } from "./query-methods.js";
        export class Relation { static readonly VALUE_METHODS = ["limit"] as const; }
        export class AssociationRelation { static readonly VALUE_METHODS = ["offset"] as const; }
        defineValueMethods(Relation);
        defineValueMethods(AssociationRelation);
        defineValueMethods(Relation);
      `,
      "query-methods.ts": `
        export function defineValueMethods(relationClass: any): void {
          for (const name of relationClass.VALUE_METHODS) {
            Object.defineProperty(relationClass.prototype, name, {
              get(this: any) { return null; },
            });
          }
        }
      `,
    });
    const names = info.fileFunctions!["query-methods.ts"].map((m) => m.name);
    expect(names).toEqual(["defineValueMethods", "limit", "offset"]);
  });

  it("credits nothing when the generator function is never called with a class", () => {
    const info = extractFromFiles("/p", {
      "relation.ts": `export class Relation {}`,
      "query-methods.ts": `
        export function defineValueMethods(relationClass: any): void {
          for (const name of ["limit"] as const) {
            Object.defineProperty(relationClass.prototype, name, {
              get(this: any) { return null; },
            });
          }
        }
      `,
    });
    const names = info.classes["relation.ts:Relation"].instanceMethods.map((m) => m.name);
    expect(names).toEqual([]);
  });
});

describe("packageFingerprint (per-package cache key)", () => {
  // Track every tmp dir we create so afterEach can clean up; otherwise
  // repeated test runs leave /tmp/fp-*/ entries behind.
  const tmpDirs: string[] = [];
  function makeTmpDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tmpDirs.push(dir);
    return dir;
  }
  afterEach(() => {
    while (tmpDirs.length > 0) {
      const dir = tmpDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function fixture(): { dir: string; files: string[] } {
    const dir = makeTmpDir("fp-");
    fs.writeFileSync(path.join(dir, "a.ts"), "export const a = 1;\n");
    fs.writeFileSync(path.join(dir, "b.ts"), "export const b = 22;\n");
    return { dir, files: [path.join(dir, "a.ts"), path.join(dir, "b.ts")] };
  }

  it("is stable across calls when nothing changed (cache HIT)", () => {
    const { dir, files } = fixture();
    expect(packageFingerprint(files, dir)).toBe(packageFingerprint(files, dir));
  });

  it("changes when file content changes (cache MISS on edit)", () => {
    const { dir, files } = fixture();
    const before = packageFingerprint(files, dir);
    // Bump mtime + write different content. Sleep 5ms because some
    // filesystems quantize mtimeMs at millisecond granularity.
    const later = new Date(Date.now() + 50);
    fs.writeFileSync(files[0], "export const a = 999;\n");
    fs.utimesSync(files[0], later, later);
    expect(packageFingerprint(files, dir)).not.toBe(before);
  });

  it("changes on rename even when count/size/maxMtime are identical", () => {
    // The earlier `count + maxMtime + sumSize` heuristic missed
    // renames. SHA over sorted (relPath, mtime, size) triples
    // catches them.
    const { dir, files } = fixture();
    const before = packageFingerprint(files, dir);
    const renamed = path.join(dir, "renamed.ts");
    fs.renameSync(files[0], renamed);
    const after = packageFingerprint([renamed, files[1]], dir);
    expect(after).not.toBe(before);
  });

  it("is independent of input order (sort makes the digest deterministic)", () => {
    const { dir, files } = fixture();
    const a = packageFingerprint(files, dir);
    const b = packageFingerprint([...files].reverse(), dir);
    expect(a).toBe(b);
  });

  it("is independent of absolute path location (uses relative paths)", () => {
    // Move the same files under a different parent dir → digest
    // unchanged once mtimes are pinned. utimesSync with a fixed Date
    // is the only filesystem-portable way to assert this; copyFile +
    // stat-restore lost sub-ms precision on some filesystems.
    const { dir, files } = fixture();
    const fixedMtime = new Date(1700000000000);
    for (const f of files) fs.utimesSync(f, fixedMtime, fixedMtime);
    const before = packageFingerprint(files, dir);

    const dir2 = makeTmpDir("fp2-");
    const moved = files.map((f) => {
      const dest = path.join(dir2, path.basename(f));
      fs.copyFileSync(f, dest);
      fs.utimesSync(dest, fixedMtime, fixedMtime);
      return dest;
    });
    expect(packageFingerprint(moved, dir2)).toBe(before);
  });
});

describe("tsLiteralValue — negative numbers", () => {
  const parseExpr = (src: string): ts.Expression => {
    const sf = ts.createSourceFile("t.ts", `const x = ${src};`, ts.ScriptTarget.Latest, true);
    const stmt = sf.statements[0] as ts.VariableStatement;
    return stmt.declarationList.declarations[0].initializer!;
  };

  it("folds a negative integer prefix-unary into an int literal", () => {
    expect(tsLiteralValue(parseExpr("-1"))).toEqual({ kind: "int", value: "-1" });
  });

  it("folds a negative float prefix-unary into a float literal", () => {
    expect(tsLiteralValue(parseExpr("-2.5"))).toEqual({ kind: "float", value: "-2.5" });
  });

  it("leaves a unary minus over a non-literal uncomparable", () => {
    expect(tsLiteralValue(parseExpr("-x"))).toBeUndefined();
  });
});

describe("extractFromProgram — @internal JSDoc on top-level functions", () => {
  it("tags an @internal-tagged export function and leaves its untagged sibling public", () => {
    const info = extractFromFiles("/p", {
      "quoting.ts": `
        /**
         * Wiring seam, not Rails surface.
         *
         * @internal
         */
        export function dispatchQuote(value: unknown): string { return ""; }

        /** Rails-facing. */
        export function quote(value: unknown): string { return ""; }
      `,
    });
    const fns = fileFunctionsOf(info, "quoting.ts");
    expect(fns.find((f) => f.name === "dispatchQuote")!.internal).toBe(true);
    expect(fns.find((f) => f.name === "quote")!.internal).toBeUndefined();
  });

  it("skips the fabricated module for a file whose exported functions are all @internal", () => {
    const info = extractFromFiles("/p", {
      "key-normalization.ts": `
        /** @internal */
        export function normalizeKey(k: string): string { return k; }
        /** @internal */
        export function denormalizeKey(k: string): string { return k; }
      `,
    });
    expect(info.modules["key-normalization.ts:KeyNormalization"]).toBeUndefined();
    expect(fileFunctionsOf(info, "key-normalization.ts").every((f) => f.internal)).toBe(true);
  });

  it("tags an @internal-tagged exported function-valued const and leaves its sibling public", () => {
    const info = extractFromFiles("/p", {
      "finder-methods.ts": `
        function bangFinder(f: () => number) { return () => f(); }
        function base(): number { return 1; }

        /** @internal */
        export const performSecondBang = bangFinder(base);

        export const secondBang = bangFinder(base);
      `,
    });
    const fns = fileFunctionsOf(info, "finder-methods.ts");
    expect(fns.find((f) => f.name === "performSecondBang")!.internal).toBe(true);
    expect(fns.find((f) => f.name === "secondBang")!.internal).toBeUndefined();
  });
});

describe("extractFromProgram — @internal JSDoc on class members", () => {
  it("tags an @internal-tagged public method and leaves its untagged sibling public", () => {
    const info = extractFromFiles("/p", {
      "abstract-adapter.ts": `
        export class AbstractAdapter {
          /** @internal */
          columnMethodNames(): string[] { return []; }

          /** @internal */
          static seamHook(): void {}

          quoteTableName(name: string): string { return name; }
        }
      `,
    });
    const cls = info.classes["abstract-adapter.ts:AbstractAdapter"];
    expect(cls.instanceMethods.find((m) => m.name === "columnMethodNames")!.internal).toBe(true);
    expect(cls.classMethods.find((m) => m.name === "seamHook")!.internal).toBe(true);
    expect(cls.instanceMethods.find((m) => m.name === "quoteTableName")!.internal).toBeUndefined();
  });

  it("tags an @internal-tagged constructor and computed-name member of a plain class", () => {
    const info = extractFromFiles("/p", {
      "signed-global-id.ts": `
        export class SignedGlobalId {
          /** @internal */
          constructor() {}

          /** @internal */
          [Symbol.toPrimitive](): string { return ""; }

          toParam(): string { return ""; }
        }
      `,
    });
    const cls = info.classes["signed-global-id.ts:SignedGlobalId"];
    expect(cls.instanceMethods.find((m) => m.name === "constructor")!.internal).toBe(true);
    expect(cls.instanceMethods.find((m) => m.name === "[Symbol.toPrimitive]")!.internal).toBe(true);
    expect(cls.instanceMethods.find((m) => m.name === "toParam")!.internal).toBeUndefined();
  });

  it("tags an @internal-tagged member of a synthesized __mixin class", () => {
    const info = extractFromFiles("/p", {
      "attributes.ts": `
        export function Attributes(Base: new () => object) {
          class M extends Base {
            /** @internal */
            loadAttributes(): void {}
            readAttribute(): void {}
          }
          return M;
        }
      `,
    });
    const mixin = info.modules["attributes.ts:Attributes__mixin"];
    expect(mixin.instanceMethods.find((m) => m.name === "loadAttributes")!.internal).toBe(true);
    expect(mixin.instanceMethods.find((m) => m.name === "readAttribute")!.internal).toBeUndefined();
  });

  it("tags an @internal-tagged constructor of a synthesized __mixin class", () => {
    const info = extractFromFiles("/p", {
      "attributes.ts": `
        export function Attributes(Base: new (...a: any[]) => object) {
          class M extends Base {
            /** @internal */
            constructor(...a: any[]) { super(...a); }
          }
          return M;
        }
      `,
    });
    const ctor = info.modules["attributes.ts:Attributes__mixin"].instanceMethods.find(
      (m) => m.name === "constructor",
    )!;
    expect(ctor.internal).toBe(true);
  });
});

describe("extractFromProgram — @noRailsEquivalent beats @internal (RFC 0121)", () => {
  const R = "@internal\n         * @noRailsEquivalent PERMANENT";
  const REASON = "PERMANENT";

  it("clears internal on a receipted top-level function and exported const", () => {
    const info = extractFromFiles("/p", {
      "arel.ts": `
        /** @internal */
        export function tagged(): void {}
        /**
         * ${R}
         */
        export function receipted(): void {}
        /**
         * ${R}
         */
        export const receiptedConst = (): void => {};
      `,
    });
    const fns = fileFunctionsOf(info, "arel.ts");
    expect(fns.find((f) => f.name === "tagged")!.internal).toBe(true);
    for (const name of ["receipted", "receiptedConst"]) {
      const fn = fns.find((f) => f.name === name)!;
      expect(fn.internal).toBeUndefined();
      expect(fn.noRailsEquivalent).toBe(REASON);
    }
  });

  it("clears internal on every @internal declaration under a file-level receipt", () => {
    const info = extractFromFiles("/p", {
      "clone-support.ts": `/** @noRailsEquivalent PERMANENT */

        /** @internal */
        export function objectClone(): void {}
        /** @internal */
        export function cloneSlot(): void {}
      `,
    });
    for (const fn of fileFunctionsOf(info, "clone-support.ts")) {
      expect(fn.internal).toBeUndefined();
    }
  });

  it("leaves internal alone where the file carries no file-level receipt", () => {
    const info = extractFromFiles("/p", {
      "plain.ts": `
        /** @internal */
        export function tagged(): void {}
      `,
    });
    expect(fileFunctionsOf(info, "plain.ts").find((f) => f.name === "tagged")!.internal).toBe(true);
  });

  it("clears internal on a receipted class member, static included", () => {
    const info = extractFromFiles("/p", {
      "select-core.ts": `
        export class SelectCore {
          /** @internal */
          tagged(): void {}
          /**
           * ${R}
           */
          receipted(): void {}
          /**
           * ${R}
           */
          static staticReceipted(): void {}
        }
      `,
    });
    const cls = info.classes["select-core.ts:SelectCore"];
    expect(cls.instanceMethods.find((m) => m.name === "tagged")!.internal).toBe(true);
    const receipted = cls.instanceMethods.find((m) => m.name === "receipted")!;
    expect(receipted.internal).toBeUndefined();
    expect(receipted.noRailsEquivalent).toBe(REASON);
    expect(cls.classMethods.find((m) => m.name === "staticReceipted")!.internal).toBeUndefined();
  });

  it("keeps internal on private, protected, #-identifier and private-param members", () => {
    const info = extractFromFiles("/p", {
      "updater.ts": `
        export class Updater {
          constructor(
            /**
             * ${R}
             */
            private factory: unknown,
            /**
             * ${R}
             */
            public seam: unknown,
          ) {}
          /**
           * ${R}
           */
          private priv(): void {}
          /**
           * ${R}
           */
          protected prot(): void {}
          /**
           * ${R}
           */
          #hidden(): void {}
        }
      `,
    });
    const cls = info.classes["updater.ts:Updater"];
    for (const name of ["factory", "priv", "prot", "hidden"]) {
      expect(cls.instanceMethods.find((m) => m.name === name)!.internal).toBe(true);
    }
    expect(cls.instanceMethods.find((m) => m.name === "seam")!.internal).toBeUndefined();
  });

  it("clears internal on a receipted property inherited through an extended interface", () => {
    const info = extractFromFiles("/p", {
      "host.ts": `
        export interface Base {
          /** @internal */
          tagged(): void;
          /**
           * ${R}
           */
          receipted(): void;
        }
        export interface Host extends Base {}
      `,
    });
    const host = info.modules["host.ts:Host"];
    expect(host.instanceMethods.find((m) => m.name === "tagged")!.internal).toBe(true);
    const receipted = host.instanceMethods.find((m) => m.name === "receipted")!;
    expect(receipted.internal).toBeUndefined();
    expect(receipted.noRailsEquivalent).toBe(REASON);
  });

  it("clears internal on a receipted member of a synthesized __mixin class, constructor included", () => {
    const info = extractFromFiles("/p", {
      "attributes.ts": `
        export function Attributes(Base: new (...a: any[]) => object) {
          class M extends Base {
            /**
             * ${R}
             */
            constructor(...a: any[]) { super(...a); }
            /** @internal */
            tagged(): void {}
            /**
             * ${R}
             */
            receipted(): void {}
          }
          return M;
        }
      `,
    });
    const mixin = info.modules["attributes.ts:Attributes__mixin"];
    expect(mixin.instanceMethods.find((m) => m.name === "constructor")!.internal).toBeUndefined();
    expect(mixin.instanceMethods.find((m) => m.name === "tagged")!.internal).toBe(true);
    expect(mixin.instanceMethods.find((m) => m.name === "receipted")!.internal).toBeUndefined();
  });
});

describe("extractFromProgram — re-export attribution", () => {
  it("marks barrel clones with reExportedFrom and leaves local declarations bare", () => {
    const info = extractFromFiles("/p", {
      "adapters/abstract-adapter.ts": `export class AbstractAdapter { quoteTableName(): void {} }`,
      "adapters/pool.ts": `export const ConnectionPool = { checkout() {} };`,
      "adapters.ts": `
        export { AbstractAdapter } from "./adapters/abstract-adapter.js";
        export { ConnectionPool } from "./adapters/pool.js";
        export class LocalHelper { helpMe(): void {} }
      `,
    });

    expect(
      info.classes["adapters/abstract-adapter.ts:AbstractAdapter"].reExportedFrom,
    ).toBeUndefined();
    expect(info.classes["adapters.ts:AbstractAdapter"].reExportedFrom).toBe(
      "adapters/abstract-adapter.ts:AbstractAdapter",
    );
    expect(info.modules["adapters.ts:ConnectionPool"]).toBeUndefined();
    expect(info.classes["adapters.ts:LocalHelper"].reExportedFrom).toBeUndefined();
  });

  it("records a re-exported plain module once, at its declaring file", () => {
    const info = extractFromFiles("/p", {
      "connection-adapters/deduplicable.ts": `
        export const Deduplicable = {
          /** @internal */
          deduplicated() {},
        };
      `,
      "connection-adapters.ts": `export { Deduplicable } from "./connection-adapters/deduplicable.js";`,
    });
    const classes = Object.values(info.classes);
    const modules = Object.values(info.modules);

    expect(info.modules["connection-adapters.ts:Deduplicable"]).toBeUndefined();
    expect(
      countTsInternalNames("connection-adapters/deduplicable.ts", classes, modules, undefined, []),
    ).toBe(1);
    expect(countTsInternalNames("connection-adapters.ts", classes, modules, undefined, [])).toBe(0);
    expect(
      collectTsFileNames("connection-adapters.ts", classes, modules, undefined).has("Deduplicable"),
    ).toBe(false);
  });

  it("re-syncs a clone's extendsFiles, which the include pass writes after cloning", () => {
    const info = extractFromFiles("/p", {
      "type/helpers/mutable.ts": `
        export const Mutable = { cast() {} };
        export type Mutable = typeof Mutable;
      `,
      "type/json.ts": `
        import { include } from "@blazetrails/activesupport";
        import { Mutable } from "./helpers/mutable.js";
        export class Json { deserialize(): void {} }
        include(Json, Mutable);
      `,
      "type.ts": `export { Json } from "./type/json.js";`,
    });

    const declaring = info.classes["type/json.ts:Json"];
    const clone = info.classes["type.ts:Json"];
    expect(clone.extends).toEqual(["Mutable"]);
    expect(clone.extendsFiles).toEqual(declaring.extendsFiles);
  });

  it("resolves a two-hop barrel chain to a fixpoint, in either file order", () => {
    const declaring = {
      "adapters/abstract-adapter.ts": `export class AbstractAdapter { quoteTableName(): void {} }`,
    };
    const mid = {
      "adapters.ts": `export { AbstractAdapter } from "./adapters/abstract-adapter.js";`,
    };
    const outer = { "index.ts": `export { AbstractAdapter } from "./adapters.js";` };

    for (const files of [
      { ...declaring, ...mid, ...outer },
      { ...outer, ...mid, ...declaring },
    ]) {
      const info = extractFromFiles("/p", files);

      expect(
        info.classes["adapters/abstract-adapter.ts:AbstractAdapter"].reExportedFrom,
      ).toBeUndefined();
      expect(info.classes["adapters.ts:AbstractAdapter"].reExportedFrom).toBe(
        "adapters/abstract-adapter.ts:AbstractAdapter",
      );
      // The outer barrel is cloned regardless of visit order, and points at the
      // DECLARING file — not at the intermediate clone it was copied from.
      expect(info.classes["index.ts:AbstractAdapter"].reExportedFrom).toBe(
        "adapters/abstract-adapter.ts:AbstractAdapter",
      );
    }
  });
});

function classOf(info: PackageInfo, name: string): ClassInfo {
  return Object.values(info.classes).find((c) => c.name === name)!;
}

describe("extractFromProgram — interface extends from another file", () => {
  it("marks an inherited member `declaredIn` the file that declares it", () => {
    const info = extractFromFiles("/p", {
      "abstract-adapter.ts": `
        export class AbstractAdapter {
          asyncEnabled(): boolean {
            return true;
          }
        }
      `,
      "schema-statements.ts": `
        import { AbstractAdapter } from "./abstract-adapter.js";

        export interface SchemaStatements extends AbstractAdapter {}

        export class SchemaStatements {
          tableExists(name: string): boolean {
            return name !== "";
          }
        }
      `,
    });
    const merged = info.modules["schema-statements.ts:SchemaStatements"];
    const inherited = merged.instanceMethods.find((m) => m.name === "asyncEnabled")!;
    expect(inherited.declaredIn).toBe("abstract-adapter.ts");
    // The interface's own file still owns what it declares itself.
    const own = classOf(info, "SchemaStatements").instanceMethods.find(
      (m) => m.name === "tableExists",
    )!;
    expect(own.declaredIn).toBeUndefined();
  });

  it("carries the declaration's params onto an inherited member", () => {
    const info = extractFromFiles("/p", {
      "tag-helper.ts": `
        export class TagHelper {
          contentTag(name: string, content?: unknown, block?: () => unknown): string {
            return name;
          }
        }
      `,
      "base.ts": `
        import { TagHelper } from "./tag-helper.js";

        export interface Base extends TagHelper {}

        export class Base {}
      `,
    });
    const inherited = info.modules["base.ts:Base"].instanceMethods.find(
      (m) => m.name === "contentTag",
    )!;
    expect(inherited.declaredIn).toBe("tag-helper.ts");
    expect(inherited.params.map((p) => [p.name, p.kind])).toEqual([
      ["name", "required"],
      ["content", "optional"],
      ["block", "optional"],
    ]);
  });
});

describe("extractFromProgram — file-level @noRailsEquivalent JSDoc", () => {
  it("records a reason written above the imports against the file", () => {
    const info = extractFromFiles("/p", {
      "libsql-adapter.ts": `
        /**
         * SQLite adapter backed by the \`libsql\` client.
         *
         * @noRailsEquivalent PERMANENT
         */
        import { SQLite3Adapter } from "./sqlite3-adapter.js";

        export class LibSQLAdapter extends SQLite3Adapter {}
      `,
      "sqlite3-adapter.ts": `export class SQLite3Adapter {}`,
    });
    expect(info.fileNoRailsEquivalent).toEqual({
      "libsql-adapter.ts": "PERMANENT",
    });
  });

  it("leaves the leading block of an import-less file as its declaration's tag", () => {
    const info = extractFromFiles("/p", {
      "connection-pool.ts": `
        /** @noRailsEquivalent PERMANENT */
        export class NullConfig {}
      `,
    });
    expect(info.fileNoRailsEquivalent).toEqual({});
    expect(classOf(info, "NullConfig").noRailsEquivalent).toBe("PERMANENT");
  });

  it("rejects a file-level reason truncated by a bare @word in its prose", () => {
    expect(() =>
      extractFromFiles("/p", {
        "libsql-adapter.ts": `
          /**
           * @noRailsEquivalent PERMANENT — trails binds each client in its own
           * subclass, the way @deprecated APIs are kept apart.
           */
          import { SQLite3Adapter } from "./sqlite3-adapter.js";

          export class LibSQLAdapter extends SQLite3Adapter {}
        `,
        "sqlite3-adapter.ts": `export class SQLite3Adapter {}`,
      }),
    ).toThrow(/truncated by a bare `@deprecated`/);
  });

  it("records a reason in a DETACHED block in an import-less file", () => {
    const info = extractFromFiles("/p", {
      "ruby-truthy.ts": `
        /**
         * Ruby truthiness, for ports of Ruby conditionals.
         *
         * @noRailsEquivalent PERMANENT
         */

        /** Only \`nil\` and \`false\` are falsey in Ruby. */
        export function isRubyTruthy(value: unknown): boolean {
          return value !== null && value !== undefined && value !== false;
        }
      `,
    });
    expect(info.fileNoRailsEquivalent).toEqual({
      "ruby-truthy.ts": "PERMANENT",
    });
  });

  it("rejects a detached file-level reason truncated by a bare @word in its prose", () => {
    expect(() =>
      extractFromFiles("/p", {
        "ruby-truthy.ts": `
          /**
           * @noRailsEquivalent PERMANENT — a language primitive, kept apart
           * the way @deprecated APIs are.
           */

          export function isRubyTruthy(value: unknown): boolean {
            return value !== false;
          }
        `,
      }),
    ).toThrow(/truncated by a bare `@deprecated`/);
  });

  it("ignores a tag written below the imports", () => {
    const info = extractFromFiles("/p", {
      "libsql-adapter.ts": `
        import { SQLite3Adapter } from "./sqlite3-adapter.js";

        /** @noRailsEquivalent PERMANENT */
        export class LibSQLAdapter extends SQLite3Adapter {}
      `,
      "sqlite3-adapter.ts": `export class SQLite3Adapter {}`,
    });
    expect(info.fileNoRailsEquivalent).toEqual({});
    expect(classOf(info, "LibSQLAdapter").noRailsEquivalent).toBe("PERMANENT");
  });
});

describe("mid-line tag mentions in reason prose", () => {
  it("reads a ruby-compat receipt that names its MRI source as the bare token", () => {
    const source = {
      "s.ts": "/** @noRailsEquivalent PERMANENT — `String#chomp` */\nexport class S {}",
    };
    const reasonIn = (dir: string) => classOf(extractFromFiles(dir, source), "S").noRailsEquivalent;
    expect(reasonIn("/p/packages/ruby-compat/lib")).toBe("PERMANENT");
    expect(() => reasonIn("/p/packages/arel/lib")).toThrow(
      /is malformed: .*s\.ts:1 — PERMANENT is/,
    );
  });

  it("throws with file:line when a tag claims neither PERMANENT nor CONVERGEABLE", () => {
    for (const reason of ["a trails-only seam", "PERMANENTLY divergent", "permanent"])
      expect(() =>
        extractFromFiles("/p", {
          "s.ts": `\n/** @noRailsEquivalent ${reason} */\nexport class S {}\n`,
        }),
      ).toThrow("/p/s.ts:2 — it states neither PERMANENT nor CONVERGEABLE");
  });

  it("rejects a malformed receipt on every tagged declaration, a namesake's included", () => {
    const bad = "\n/** @noRailsEquivalent PERMANENT: prose */\n";
    const good = "\n/** @noRailsEquivalent PERMANENT */\n";
    for (const [line, text] of [
      [4, `export class A {${good}go() {} } export class B {${bad}go() {} }`],
      [2, `${bad}export class C {}`],
      [
        2,
        `\n/** @noRailsEquivalent PERMANENT MOVED-BY-SHORT-NAME: a, b is prose */ export class M {}`,
      ],
      [2, `${bad}export interface I { a(): void }`],
      [2, `${bad}export const K = 1;`],
      [2, `${bad}import "./x.js";\nexport class D {}`],
    ] as const)
      expect(() => extractFromFiles("/p", { "s.ts": text }), text).toThrow(
        `/p/s.ts:${line} — PERMANENT is followed by prose`,
      );
  });

  it("mints no @noRailsEquivalent from a mention", () => {
    const info = extractFromSource(`
      class Foo {
        /**
         * has_attribute?: trails generates the readers at the
         *   end of every schema load (tagged @noRailsEquivalent against docs/porting/attribute-readers.md's
         *   "Generated attribute readers are properties").
         */
        aliasAttributeMethodDefinition(): void {}
      }
    `);
    const method = info.instanceMethods.find((m) => m.name === "aliasAttributeMethodDefinition")!;
    expect(method.noRailsEquivalent).toBeUndefined();
  });

  it("mints no @internal from a mention", () => {
    const info = extractFromSource(`
      class Foo {
        /**
         * attribute_types: the seam this replaces is
         *   the wiring one, which is why it carries @internal rather than a name.
         */
        registerModel(): void {}
      }
    `);
    const method = info.instanceMethods.find((m) => m.name === "registerModel")!;
    expect(method.internal).toBeUndefined();
  });

  it("mints no tag from a hang-indented continuation line, as ANY_TAG_LINE reads it", () => {
    const info = extractFromSource(`
      class Foo {
        /**
         * has_attribute?: the readers are generated
         *   at schema load, tagged
         *   @noRailsEquivalent against CLAUDE.md's ratified rule.
         */
        aliasAttributeMethodDefinition(): void {}
      }
    `);
    const method = info.instanceMethods.find((m) => m.name === "aliasAttributeMethodDefinition")!;
    expect(method.noRailsEquivalent).toBeUndefined();
  });

  it("mints no @missingRailsArgs from a mention", () => {
    const info = extractFromSource(`
      class Foo {
        /**
         * type_for_attribute: the shape differs, but a
         *   tag of the @missingRailsArgs family would be the wrong one here.
         */
        typeForAttribute(): void {}
      }
    `);
    const method = info.instanceMethods.find((m) => m.name === "typeForAttribute")!;
    expect(method.missingRailsArgs).toBeUndefined();
  });
});

describe("extractFromProgram — @noRailsEquivalent JSDoc", () => {
  it("records the reason on a tagged class member and leaves its sibling bare", () => {
    const info = extractFromSource(`
      class Foo {
        /**
         * Registry hook — public by design; an internal tag would be a lie.
         *
         * @noRailsEquivalent PERMANENT
         */
        registerModel(): void {}

        save(): void {}
      }
    `);
    const registerModel = info.instanceMethods.find((m) => m.name === "registerModel")!;
    expect(registerModel.noRailsEquivalent).toBe("PERMANENT");
    expect(registerModel.internal).toBeUndefined();
    expect(info.instanceMethods.find((m) => m.name === "save")!.noRailsEquivalent).toBeUndefined();
  });

  it("records the reason on a tagged getter and a tagged static method", () => {
    const info = extractFromSource(`
      class Foo {
        /** @noRailsEquivalent PERMANENT */
        get pending(): boolean { return true; }

        /** @noRailsEquivalent PERMANENT */
        static findGlobalId(): void {}
      }
    `);
    expect(info.instanceMethods.find((m) => m.name === "pending")!.noRailsEquivalent).toBe(
      "PERMANENT",
    );
    expect(info.classMethods.find((m) => m.name === "findGlobalId")!.noRailsEquivalent).toBe(
      "PERMANENT",
    );
  });

  it("records the reason on a tagged top-level exported function", () => {
    const info = extractFromFiles("/p", {
      "associations.ts": `
        /** @noRailsEquivalent PERMANENT */
        export function registerModel(): void {}

        export function hasMany(): void {}
      `,
    });
    const fns = fileFunctionsOf(info, "associations.ts");
    expect(fns.find((f) => f.name === "registerModel")!.noRailsEquivalent).toBe("PERMANENT");
    expect(fns.find((f) => f.name === "hasMany")!.noRailsEquivalent).toBeUndefined();
  });

  it("records the reason on a tagged object-literal module", () => {
    const info = extractFromFiles("/p", {
      "quoting.ts": `
        /** @noRailsEquivalent PERMANENT */
        export const AbstractSchemaQuoter = {
          quoteColumnName(name: string): string { return name; },
        };

        export const OtherQuoter = {
          quoteColumnName(name: string): string { return name; },
        };
      `,
    });
    expect(info.modules["quoting.ts:AbstractSchemaQuoter"].noRailsEquivalent).toBe("PERMANENT");
    expect(info.modules["quoting.ts:OtherQuoter"].noRailsEquivalent).toBeUndefined();
  });

  it("drops the reason on a renamed export of a tagged declaration", () => {
    const info = extractFromFiles("/p", {
      "routes-helpers.ts": `
        /** @noRailsEquivalent PERMANENT */
        export function withRoutesHelpers(): void {}

        export { withRoutesHelpers as with };
      `,
    });
    const fns = fileFunctionsOf(info, "routes-helpers.ts");
    expect(fns.find((f) => f.name === "withRoutesHelpers")!.noRailsEquivalent).toBe("PERMANENT");
    expect(fns.find((f) => f.name === "with")!.noRailsEquivalent).toBeUndefined();
  });

  it("counts a named re-export as the re-exporting file's own surface", () => {
    const info = extractFromFiles("/p", {
      "transliterate.ts": `
        export function parameterize(string: string): string { return string; }
      `,
      "inflector.ts": `
        export { parameterize } from "./transliterate.js";
      `,
    });
    expect(fileFunctionsOf(info, "transliterate.ts").map((f) => f.name)).toContain("parameterize");
    expect(fileFunctionsOf(info, "inflector.ts").map((f) => f.name)).toContain("parameterize");
  });

  it("does not count an `export *` barrel's members as the barrel's surface", () => {
    const info = extractFromFiles("/p", {
      "transliterate.ts": `
        export function parameterize(string: string): string { return string; }
      `,
      "index.ts": `
        export * from "./transliterate.js";
      `,
    });
    expect((info.fileFunctions?.["index.ts"] ?? []).map((f) => f.name)).not.toContain(
      "parameterize",
    );
  });

  it("reads a renamed export's own reason instead of the declaration's", () => {
    const info = extractFromFiles("/p", {
      "registry.ts": `
        /** @noRailsEquivalent PERMANENT */
        export function registerModelClass(): void {}

        /** @noRailsEquivalent CONVERGEABLE drop-the-alias */
        export { registerModelClass as registerModel };
      `,
    });
    const fns = fileFunctionsOf(info, "registry.ts");
    expect(fns.find((f) => f.name === "registerModelClass")!.noRailsEquivalent).toBe("PERMANENT");
    expect(fns.find((f) => f.name === "registerModel")!.noRailsEquivalent).toBe(
      "CONVERGEABLE drop-the-alias",
    );
  });

  it("records the reason on a tagged object-literal module member", () => {
    const methods = objectLiteralMethods(`
      export const QueryMethods = {
        /** @noRailsEquivalent PERMANENT */
        eachAsync() {},
        where() {},
      };
    `);
    expect(methods.find((m) => m.name === "eachAsync")!.noRailsEquivalent).toBe("PERMANENT");
    expect(methods.find((m) => m.name === "where")!.noRailsEquivalent).toBeUndefined();
  });

  it("joins continuation lines into one reason", () => {
    const info = extractFromSource(`
      class Foo {
        /**
         * @noRailsEquivalent CONVERGEABLE
         *   reach-the-pool-through-the-adapter
         */
        withConnection(): void {}
      }
    `);
    expect(info.instanceMethods.find((m) => m.name === "withConnection")!.noRailsEquivalent).toBe(
      "CONVERGEABLE reach-the-pool-through-the-adapter",
    );
  });

  it("records the reason on a synthesized __mixin member", () => {
    const info = extractFromFiles("/p", {
      "attributes.ts": `
        export function Attributes(Base: new () => object) {
          class M extends Base {
            /** @noRailsEquivalent PERMANENT */
            loadAttributes(): void {}
          }
          return M;
        }
      `,
    });
    const mixin = info.modules["attributes.ts:Attributes__mixin"];
    expect(mixin.instanceMethods.find((m) => m.name === "loadAttributes")!.noRailsEquivalent).toBe(
      "PERMANENT",
    );
  });

  it("leaves an inherited __mixin member's tag on its declaring file only", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `
        export class Base {
          /** @noRailsEquivalent PERMANENT */
          dispose(): void {}
        }
      `,
      "attributes.ts": `
        import { Base } from "./base.js";
        export function Attributes(B: typeof Base) {
          class M extends B {
            loadAttributes(): void {}
          }
          return M;
        }
      `,
    });
    const mixin = info.modules["attributes.ts:Attributes__mixin"];
    const dispose = mixin.instanceMethods.find((m) => m.name === "dispose")!;
    expect(dispose.declaredIn).toBe("base.ts");
    expect(dispose.noRailsEquivalent).toBeUndefined();
    expect(
      info.classes["base.ts:Base"].instanceMethods.find((m) => m.name === "dispose")!
        .noRailsEquivalent,
    ).toBe("PERMANENT");
  });

  it("records the reason on a synthesized __mixin constructor", () => {
    const info = extractFromFiles("/p", {
      "attributes.ts": `
        export function Attributes(Base: new () => object) {
          class M extends Base {
            /** @noRailsEquivalent PERMANENT */
            constructor() { super(); }
          }
          return M;
        }
      `,
    });
    const ctor = info.modules["attributes.ts:Attributes__mixin"].instanceMethods.find(
      (m) => m.name === "constructor",
    )!;
    expect(ctor.noRailsEquivalent).toBe("PERMANENT");
    expect(ctor.line).toBe(5);
    expect(ctor.declaredIn).toBeUndefined();
  });

  it("leaves a synthesized __mixin constructor bare when the inner class declares none", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `
        export class Base {
          /** @noRailsEquivalent PERMANENT */
          constructor() {}
        }
      `,
      "attributes.ts": `
        import { Base } from "./base.js";
        export function Attributes(B: typeof Base) {
          class M extends B {}
          return M;
        }
      `,
    });
    const ctor = info.modules["attributes.ts:Attributes__mixin"].instanceMethods.find(
      (m) => m.name === "constructor",
    )!;
    expect(ctor.noRailsEquivalent).toBeUndefined();
    expect(ctor.internal).toBeUndefined();
    expect(ctor.declaredIn).toBe("base.ts");
    expect(ctor.line).toBe(4);
  });

  it("inherits a foreign base constructor's visibility onto the synthesized __mixin entry", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `
        export class Base {
          readonly tag = "base";

          protected constructor() {}
        }
      `,
      "attributes.ts": `
        import { Base } from "./base.js";
        export function Attributes(B: typeof Base) {
          class M extends B {}
          return M;
        }
      `,
    });
    const ctor = info.modules["attributes.ts:Attributes__mixin"].instanceMethods.find(
      (m) => m.name === "constructor",
    )!;
    expect(ctor.visibility).toBe("protected");
    expect(ctor.internal).toBe(true);
    expect(ctor.declaredIn).toBe("base.ts");
    // Line 5 of base.ts, not line 3 — the factory's line in attributes.ts.
    expect(ctor.line).toBe(5);
  });

  it("extracts parameters onto a synthesized __mixin member", () => {
    const info = extractFromFiles("/p", {
      "attributes.ts": `
        export function Attributes(Base: new () => object) {
          class M extends Base {
            writeAttribute(name: string, value?: unknown): void {}
            get attributes(): object { return {}; }
          }
          return M;
        }
      `,
    });
    const mixin = info.modules["attributes.ts:Attributes__mixin"];
    expect(mixin.instanceMethods.find((m) => m.name === "writeAttribute")!.params).toEqual([
      { name: "name", kind: "required", type: "string" },
      { name: "value", kind: "optional", type: "unknown" },
    ]);
    expect(mixin.instanceMethods.find((m) => m.name === "attributes")!.params).toEqual([]);
  });

  it("records a protected member the factory's return type hides", () => {
    const info = extractFromFiles("/p", {
      "fallbacks.ts": `
        interface Methods { translate(locale: string): unknown; }
        export function Fallbacks(Base: new () => object): (new () => Methods) {
          class F extends Base {
            translate(locale: string): unknown { return locale; }
            protected onFallback(locale: string): void {}
          }
          return F as never;
        }
      `,
    });
    const mixin = info.modules["fallbacks.ts:Fallbacks__mixin"];
    const onFallback = mixin.instanceMethods.find((m) => m.name === "onFallback")!;
    expect(onFallback.visibility).toBe("protected");
    expect(onFallback.file).toBe("fallbacks.ts");
    expect(mixin.instanceMethods.find((m) => m.name === "translate")!.declaredIn).toBeUndefined();
  });

  it("extracts parameters onto a foreign synthesized __mixin member", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `
        export class Base {
          dispose(reason: string): void {}
        }
      `,
      "attributes.ts": `
        import { Base } from "./base.js";
        export function Attributes(B: typeof Base) {
          class M extends B {}
          return M;
        }
      `,
    });
    const dispose = info.modules["attributes.ts:Attributes__mixin"].instanceMethods.find(
      (m) => m.name === "dispose",
    )!;
    expect(dispose.declaredIn).toBe("base.ts");
    expect(dispose.params).toEqual([{ name: "reason", kind: "required", type: "string" }]);
  });

  it("extracts option keys onto a synthesized __mixin member", () => {
    const info = extractFromFiles("/p", {
      "attributes.ts": `
        export function Attributes(Base: new () => object) {
          class M extends Base {
            reload(options: { lock?: boolean; readonly?: boolean }): void {}
          }
          return M;
        }
      `,
    });
    expect(
      info.modules["attributes.ts:Attributes__mixin"].instanceMethods.find(
        (m) => m.name === "reload",
      )!.optionKeys,
    ).toEqual(["lock", "readonly"]);
  });

  it("reads option keys off an options hash carried as a keyword", () => {
    const info = extractFromFiles("/p", {
      "delegated-type.ts": `
        export function defineDelegatedTypeMethods(
          role: string,
          { types, options }: { types: string[]; options: { foreignKey?: string; primaryKey?: string } },
        ): void {}
        export function bag(kwargs: { types: string[]; options: Record<string, unknown> }): void {}
      `,
    });
    const fns = Object.values(info.modules).flatMap((m) => [
      ...m.instanceMethods,
      ...m.classMethods,
    ]);
    expect(fns.find((m) => m.name === "defineDelegatedTypeMethods")!.optionKeys).toEqual([
      "foreignKey",
      "primaryKey",
    ]);
    expect(fns.find((m) => m.name === "bag")!.optionKeys).toBeNull();
  });

  it("compares the keys a type names beside an index signature", () => {
    const info = extractFromFiles("/p", {
      "tags.ts": `
        type Record<K extends string, T> = { [P in K]: T };
        type TagOptions = { escape?: boolean } & Record<string, unknown>;
        interface Open { raw?: boolean; [key: string]: unknown }
        export function intersected(options: TagOptions): void {}
        export function inline(options: { a?: 1 } & { [key: string]: unknown }): void {}
        export function indexed(options: Open): void {}
        export function literal(options: { b?: 1; [key: string]: unknown }): void {}
        export function carried(role: string, kwargs: { options: TagOptions }): void {}
        export function bag(options: Record<string, unknown>): void {}
        export function indexOnly(options: { [key: string]: unknown }): void {}
      `,
    });
    const keys = Object.fromEntries(
      Object.values(info.modules)
        .flatMap((m) => [...m.instanceMethods, ...m.classMethods])
        .map((m) => [m.name, m.optionKeys]),
    );
    expect(keys).toEqual({
      intersected: ["escape"],
      inline: ["a"],
      indexed: ["raw"],
      literal: ["b"],
      carried: ["escape"],
      bag: null,
      indexOnly: null,
    });
  });

  it("does not read an array or a byte array as an option hash", () => {
    const info = extractFromFiles("/p", {
      "lists.ts": `
        interface Array<T> { length: number; push(item: T): number; [n: number]: T }
        interface Bytes { byteLength: number; [n: number]: number }
        interface Row { name?: string; [n: number]: unknown; [key: string]: unknown }
        export function list(names: Array<string>): void {}
        export function bytes(data: Bytes): void {}
        export function carried(role: string, kwargs: { options: Array<string> }): void {}
        export function row(options: Row): void {}
      `,
    });
    const keys = Object.fromEntries(
      Object.values(info.modules)
        .flatMap((m) => [...m.instanceMethods, ...m.classMethods])
        .map((m) => [m.name, m.optionKeys]),
    );
    expect(keys).toEqual({ list: null, bytes: null, carried: null, row: ["name"] });
  });

  it("reads option keys off the body, not the options type", () => {
    const info = extractFromFiles("/p", {
      "schema-definitions.ts": `
        interface ColumnOptions { limit?: number; null?: boolean; precision?: number; after?: string; type?: string; unsigned?: boolean }
        declare function fetch(h: object, k: string, d?: unknown): unknown;
        declare function valuesAt(h: object, ...k: string[]): unknown[];
        export function timestamps(options: ColumnOptions = {}): void {
          column("created_at", options);
        }
        export function reads(name: string, options: ColumnOptions = {}): void {
          if (options.null) return;
          options.unsigned = true;
          options.limit ??= 8;
          const { precision, ...rest } = options;
          const copy = { ...rest };
          if ("after" in copy) fetch(options as object, "type", null);
        }
        export function destructured({ limit, ...options }: ColumnOptions): void {
          valuesAt(options, "null", "after");
          delete options.precision;
        }
        export function inert(options: ColumnOptions = {}): void {
          options.toString();
          options.hasOwnProperty("null");
          let limit, rest: ColumnOptions;
          ({ limit, ...rest } = options);
          const { after: { length } = "" } = rest;
        }
        export function bag({ types, options }: { types: string[]; options: ColumnOptions }): void {
          options["limit"];
        }
        export declare function bodiless(options: ColumnOptions): void;
        declare function column(name: string, options: ColumnOptions): void;
      `,
    });
    const fns = Object.values(info.modules).flatMap((m) => [
      ...m.instanceMethods,
      ...m.classMethods,
    ]);
    const reads = (name: string) => fns.find((m) => m.name === name)!.optionReads;
    expect(reads("timestamps")).toEqual([]);
    expect(reads("reads")).toEqual(["after", "limit", "null", "precision", "type"]);
    expect(reads("destructured")).toEqual(["after", "limit", "null", "precision"]);
    expect(reads("inert")).toEqual(["after", "limit", "null"]);
    expect(reads("bag")).toEqual(["limit"]);
    expect(reads("bodiless")).toBeUndefined();
    expect(fns.find((m) => m.name === "timestamps")!.optionKeys).toHaveLength(6);
  });

  it("follows a copy made through a ruby-compat call or a reassignment", () => {
    const info = extractFromFiles("/p", {
      "schema-statements.ts": `
        interface Options { foreignKey?: object; ifExists?: boolean; column?: string }
        declare function slice(h: object, ...k: string[]): Options;
        export function removeReference(refName: string, { foreignKey, ...options }: Options = {}): void {
          const conditionalOptions = slice(options, "ifExists");
          let foreignKeyOptions: Options;
          foreignKeyOptions = { ...foreignKey, ...conditionalOptions };
          foreignKeyOptions.column ??= refName;
          foreignKeyOptions = { column: refName };
          foreignKeyOptions.reassigned;
        }
      `,
    });
    const fn = Object.values(info.modules)
      .flatMap((m) => [...m.instanceMethods, ...m.classMethods])
      .find((m) => m.name === "removeReference")!;
    expect(fn.optionReads).toEqual(["column", "foreignKey"]);
  });

  it("takes a non-trailing param named options as the options hash", () => {
    const info = extractFromFiles("/p", {
      "collection-caching.ts": `
        interface RenderOptions { cached?: boolean; as?: string }
        interface View { controller: { performCaching?: boolean } }
        export function isWillCache(options: RenderOptions, view: View): boolean {
          return options.cached === true && view.controller.performCaching === true;
        }
      `,
    });
    const fn = Object.values(info.modules)
      .flatMap((m) => [...m.instanceMethods, ...m.classMethods])
      .find((m) => m.name === "isWillCache")!;
    expect(fn.optionKeys).toEqual(["as", "cached"]);
    expect(fn.optionReads).toEqual(["cached"]);
  });

  it("extracts parameters onto a synthesized __mixin constructor", () => {
    const info = extractFromFiles("/p", {
      "attributes.ts": `
        export function Attributes(Base: new () => object) {
          class M extends Base {
            constructor(attrs: object, options: { strict?: boolean } = {}) { super(); }
          }
          return M;
        }
      `,
    });
    const ctor = info.modules["attributes.ts:Attributes__mixin"].instanceMethods.find(
      (m) => m.name === "constructor",
    )!;
    expect(ctor.params.map((p) => [p.name, p.kind])).toEqual([
      ["attrs", "required"],
      ["options", "optional"],
    ]);
    expect(ctor.optionKeys).toEqual(["strict"]);
  });

  it("leaves a synthesized __mixin constructor's params empty when the inner class declares none", () => {
    const info = extractFromFiles("/p", {
      "attributes.ts": `
        export function Attributes(Base: new () => object) {
          class M extends Base {}
          return M;
        }
      `,
    });
    const ctor = info.modules["attributes.ts:Attributes__mixin"].instanceMethods.find(
      (m) => m.name === "constructor",
    )!;
    expect(ctor.params).toEqual([]);
  });

  it("records the reason on tagged namespace members", () => {
    const info = extractFromFiles("/p", {
      "locator.ts": `
        export namespace Locator {
          /** @noRailsEquivalent PERMANENT */
          export function findGlobalId(): void {}

          /** @noRailsEquivalent PERMANENT */
          export const findSignedGlobalId = (): void => {};

          export function locate(): void {}
        }
      `,
    });
    const ns = info.modules["locator.ts:Locator"];
    const reasonOf = (name: string) =>
      ns.instanceMethods.find((m) => m.name === name)!.noRailsEquivalent;
    expect(reasonOf("findGlobalId")).toBe("PERMANENT");
    expect(reasonOf("findSignedGlobalId")).toBe("PERMANENT");
    expect(reasonOf("locate")).toBeUndefined();
  });

  it("records the reason on a tagged interface method signature", () => {
    const info = extractFromFiles("/p", {
      "quoting.ts": `
        export interface Quoting {
          /** @noRailsEquivalent PERMANENT */
          quoteAsync(value: unknown): Promise<string>;

          quote(value: unknown): string;
        }
      `,
    });
    const iface = info.classes["quoting.ts:Quoting"] ?? info.modules["quoting.ts:Quoting"];
    expect(iface.instanceMethods.find((m) => m.name === "quoteAsync")!.noRailsEquivalent).toBe(
      "PERMANENT",
    );
    expect(
      iface.instanceMethods.find((m) => m.name === "quote")!.noRailsEquivalent,
    ).toBeUndefined();
  });

  it("marks an interface's own @internal members internal unless a receipt yields", () => {
    const info = extractFromFiles("/p", {
      "behavior.ts": `
        export interface Behavior {
          /** @internal */
          buildResponse(klass: unknown): unknown;
          /** @internal */
          _htmlDocument?: unknown;
          /**
           * @internal
           * @noRailsEquivalent PERMANENT
           */
          wrapExecution(block: () => unknown): unknown;
          process(action: string): unknown;
        }
      `,
    });
    const iface = info.classes["behavior.ts:Behavior"] ?? info.modules["behavior.ts:Behavior"];
    const internal = (name: string) => iface.instanceMethods.find((m) => m.name === name)!.internal;
    expect(internal("buildResponse")).toBe(true);
    expect(internal("_htmlDocument")).toBe(true);
    expect(internal("wrapExecution")).toBeUndefined();
    expect(internal("process")).toBeUndefined();
  });

  it("records interface property signatures alongside method signatures", () => {
    const info = extractFromFiles("/p", {
      "locator.ts": `
        type Resolver = (id: unknown, scope: string) => unknown;

        export interface LocatorModel {
          name: string;
          primaryKey?: string | string[];
          locate: (id: unknown) => Promise<unknown>;
          resolve: Resolver;
          /** @noRailsEquivalent PERMANENT */
          findGlobalId: (id: string) => Promise<unknown>;
          find(id: unknown): Promise<unknown>;
        }
      `,
    });
    const iface = info.modules["locator.ts:LocatorModel"];
    expect(iface.instanceMethods.map((m) => m.name).sort()).toEqual([
      "find",
      "findGlobalId",
      "locate",
      "name",
      "primaryKey",
      "resolve",
    ]);
    expect(iface.instanceMethods.find((m) => m.name === "locate")!.params).toHaveLength(1);
    expect(iface.instanceMethods.find((m) => m.name === "resolve")!.params).toHaveLength(2);
    expect(iface.instanceMethods.find((m) => m.name === "name")!.params).toEqual([]);
    expect(iface.instanceMethods.find((m) => m.name === "findGlobalId")!.noRailsEquivalent).toBe(
      "PERMANENT",
    );
    expect(iface.interfaceMembers).toContain("name");
  });

  it("leaves an extends-resolved member's tag on its declaring file only", () => {
    const info = extractFromFiles("/p", {
      "relation-base.ts": `
        export interface RelationBase {
          /** @noRailsEquivalent PERMANENT */
          then(onFulfilled: () => void): void;

          where(): void;
        }
      `,
      "relation.ts": `
        import type { RelationBase } from "./relation-base.js";
        export interface Relation extends RelationBase {}
      `,
    });
    const base =
      info.classes["relation-base.ts:RelationBase"] ??
      info.modules["relation-base.ts:RelationBase"];
    expect(base.instanceMethods.find((m) => m.name === "then")!.noRailsEquivalent).toBe(
      "PERMANENT",
    );
    const rel = info.classes["relation.ts:Relation"] ?? info.modules["relation.ts:Relation"];
    const then = rel.instanceMethods.find((m) => m.name === "then")!;
    expect(then.declaredIn).toBe("relation-base.ts");
    expect(then.noRailsEquivalent).toBeUndefined();
    expect(rel.instanceMethods.find((m) => m.name === "where")!.declaredIn).toBe(
      "relation-base.ts",
    );
  });

  it("records the reason on a tagged class declaration", () => {
    const info = extractFromFiles("/p", {
      "connection-pool.ts": `
        /** @noRailsEquivalent PERMANENT */
        export class NullConfig {}

        export class NullPool {}
      `,
    });
    expect(info.classes["connection-pool.ts:NullConfig"].noRailsEquivalent).toBe("PERMANENT");
    expect(info.classes["connection-pool.ts:NullPool"].noRailsEquivalent).toBeUndefined();
  });

  it("records the reason on a tagged interface and namespace declaration", () => {
    const info = extractFromFiles("/p", {
      "seams.ts": `
        /** @noRailsEquivalent PERMANENT */
        export interface Quoting {}

        /** @noRailsEquivalent PERMANENT */
        export namespace Locator {}

        export interface Plain {}
      `,
    });
    expect(info.modules["seams.ts:Quoting"].noRailsEquivalent).toBe("PERMANENT");
    expect(info.modules["seams.ts:Locator"].noRailsEquivalent).toBe("PERMANENT");
    expect(info.modules["seams.ts:Plain"].noRailsEquivalent).toBeUndefined();
    // extra-surface.ts spreads a declaration tag onto members for interfaces
    // only, so the kind has to survive into the manifest.
    expect(info.modules["seams.ts:Quoting"].isInterface).toBe(true);
    expect(info.modules["seams.ts:Locator"].isInterface).toBeUndefined();
  });

  it("keeps a declaration-merged interface's tag when the untagged half is walked first", () => {
    const info = extractFromFiles("/p", {
      "seams.ts": `
        export interface Quoting {
          quote(value: unknown): string;
        }

        /** @noRailsEquivalent PERMANENT */
        export interface Quoting {
          quoteAsync(value: unknown): Promise<string>;
        }
      `,
    });
    expect(info.modules["seams.ts:Quoting"].noRailsEquivalent).toBe("PERMANENT");
  });

  it("throws when a class declaration's tag carries no reason", () => {
    expect(() =>
      extractFromFiles("/p", {
        "connection-pool.ts": `
          /** @noRailsEquivalent */
          export class NullConfig {}
        `,
      }),
    ).toThrow(/@noRailsEquivalent needs a reason/);
  });

  it("throws when an interface declaration's tag carries no reason", () => {
    expect(() =>
      extractFromFiles("/p", {
        "seams.ts": `
          /** @noRailsEquivalent */
          export interface Quoting {}
        `,
      }),
    ).toThrow(/@noRailsEquivalent needs a reason/);
  });

  it("throws when a namespace declaration's tag carries no reason", () => {
    expect(() =>
      extractFromFiles("/p", {
        "seams.ts": `
          /** @noRailsEquivalent */
          export namespace Locator {}
        `,
      }),
    ).toThrow(/@noRailsEquivalent needs a reason/);
  });

  it("throws with file:line when a CONVERGEABLE tag names no story id", () => {
    for (const reason of ["CONVERGEABLE", "CONVERGEABLE — prose", "CONVERGEABLE (story: x-y)"]) {
      expect(() =>
        extractFromFiles("/p", {
          "seams.ts": `\n/** @noRailsEquivalent ${reason} */\nexport class Seam {}\n`,
        }),
      ).toThrow(/CONVERGEABLE needs a story id: .*seams\.ts:2/);
    }
  });

  it("accepts a CONVERGEABLE tag whose first token is a story id, and a bare PERMANENT", () => {
    const info = extractFromFiles("/p", {
      "seams.ts": `
        /** @noRailsEquivalent CONVERGEABLE port-the-seam */
        export class Seam {}
        /** @noRailsEquivalent PERMANENT */
        export class Fact {}
      `,
    });
    const reasons = Object.values(info.classes).map((c) => c.noRailsEquivalent);
    expect(reasons).toEqual(["CONVERGEABLE port-the-seam", "PERMANENT"]);
  });

  it("throws when the tag carries no reason", () => {
    expect(() =>
      extractFromSource(`
        class Foo {
          /** @noRailsEquivalent */
          registerModel(): void {}
        }
      `),
    ).toThrow(/@noRailsEquivalent needs a reason/);
  });

  it("throws when a bare tag name in the reason truncates it", () => {
    expect(() =>
      extractFromSource(`
        class Foo {
          /**
           * @noRailsEquivalent PERMANENT; @internal is the wrong tool here
           * because the method is real Rails-facing surface.
           */
          initializeAssociations(): void {}
        }
      `),
    ).toThrow(/truncated by a bare `@internal`/);
  });

  it("accepts a @perf receipt after @noRailsEquivalent", () => {
    expect(() =>
      extractFromSource(`
        class Foo {
          /**
           * @noRailsEquivalent PERMANENT
           * @perf 100ns — PERMANENT
           */
          clearCache(): void {}
        }
      `),
    ).not.toThrow();
  });

  it("throws when a prose tag name wraps onto the start of a continuation line", () => {
    expect(() =>
      extractFromSource(`
        class Foo {
          /**
           * @noRailsEquivalent PERMANENT; the method is real Rails-facing
           * @internal is the wrong tool here because callers depend on it.
           */
          initializeAssociations(): void {}
        }
      `),
    ).toThrow(/truncated by a bare `@internal`.*move it above `@noRailsEquivalent`/s);
  });

  it("reports the offending interface member instead of crashing on the tag order", () => {
    expect(() =>
      extractFromFiles("/p", {
        "seams.ts": `
          export interface Quoting {
            /**
             * @noRailsEquivalent PERMANENT; the member is real Rails-facing
             * @internal is the wrong tool here because callers depend on it.
             */
            quoteBound(): string;
          }
        `,
      }),
    ).toThrow(/truncated by a bare `@internal`.*seams\.ts/s);
  });

  it("initializes TAGS_ALLOWED_AFTER_NO_RAILS_EQUIVALENT before the worker dispatch", () => {
    const src = fs.readFileSync(
      path.join(import.meta.dirname, "../../lib/api-compare/extract-ts-api.ts"),
      "utf8",
    );
    const constAt = src.indexOf("const TAGS_ALLOWED_AFTER_NO_RAILS_EQUIVALENT");
    const dispatchAt = src.indexOf("if (!isMainThread && parentPort)");
    expect(constAt).toBeGreaterThan(-1);
    expect(dispatchAt).toBeGreaterThan(-1);
    expect(constAt).toBeLessThan(dispatchAt);
  });

  it("accepts a deliberate @internal placed above @noRailsEquivalent", () => {
    const foo = extractFromSource(`
      class Foo {
        /**
         * @internal
         *
         * @noRailsEquivalent PERMANENT
         */
        recordTouchedTables(): void {}
      }
    `);
    expect(
      foo.instanceMethods.find((m) => m.name === "recordTouchedTables")!.noRailsEquivalent,
    ).toBe("PERMANENT");
  });

  it("accepts a following tag that starts its own line", () => {
    const foo = extractFromSource(`
      class Foo {
        /**
         * @noRailsEquivalent PERMANENT
         * @param name the model name
         */
        registerModel(name: string): void {}
      }
    `);
    expect(foo.instanceMethods.find((m) => m.name === "registerModel")!.noRailsEquivalent).toBe(
      "PERMANENT",
    );
  });
});

describe("sub-package de-overlap", () => {
  const tmpDirs: string[] = [];
  afterEach(() => {
    while (tmpDirs.length > 0) {
      fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
    }
  });

  /** src/{parent.ts, support/{helper.ts}} — `support` is the sub-package root. */
  function fixture(): { srcDir: string; subDir: string } {
    const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), "deoverlap-"));
    tmpDirs.push(srcDir);
    const subDir = path.join(srcDir, "support");
    fs.mkdirSync(subDir);
    fs.writeFileSync(
      path.join(srcDir, "parent.ts"),
      'import { Helper } from "./support/helper.js";\nexport class Parent {\n  use(): typeof Helper {\n    return Helper;\n  }\n}\n',
    );
    fs.writeFileSync(
      path.join(subDir, "helper.ts"),
      "export class Helper {\n  ddl(): void {}\n}\n",
    );
    return { srcDir, subDir };
  }

  it("maps activerecord's src/support to the activerecord-test-support package", () => {
    expect(overlappingSubDirs("activerecord")).toEqual([
      path.join(packageSrcDir("activerecord"), "mysql2"),
    ]);
    expect(packageSrcDir("activerecord-test-support")).toBe(
      path.join(path.dirname(packageSrcDir("activerecord")), "test", "support"),
    );
  });

  it("leaves sibling sub-packages (actionpack) with nothing to exclude", () => {
    expect(overlappingSubDirs("actiondispatch")).toEqual([]);
    expect(overlappingSubDirs("actioncontroller")).toEqual([]);
  });

  it("omits an excluded subdir from the walked file list", () => {
    const { srcDir, subDir } = fixture();
    expect(walkTsFilesSync(srcDir, COMPARED_TS_FILES)).toContain(path.join(subDir, "helper.ts"));
    expect(walkTsFilesSync(srcDir, COMPARED_TS_FILES, [subDir])).toEqual([
      path.join(srcDir, "parent.ts"),
    ]);
  });

  it("omits an excluded subdir's classes even when the parent imports them", () => {
    const { srcDir, subDir } = fixture();
    const options: ts.CompilerOptions = {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      skipLibCheck: true,
    };
    const entry = [path.join(srcDir, "parent.ts")];

    const withOverlap = extractFromProgram(ts.createProgram(entry, options), srcDir);
    expect(Object.keys(withOverlap.classes).sort()).toEqual([
      "parent.ts:Parent",
      "support/helper.ts:Helper",
    ]);

    const deOverlapped = extractFromProgram(ts.createProgram(entry, options), srcDir, [subDir]);
    expect(Object.keys(deOverlapped.classes)).toEqual(["parent.ts:Parent"]);
  });
});

/**
 * Every `MethodInfo` emit site in the extractor, pinned in one fixture.
 *
 * Adding a per-method declaration-derived field means visiting every site that
 * must copy it, and there is no mechanical way to enumerate those sites from
 * the source — PR #5358 found them one review round at a time and guessed
 * wrong twice. This fixture tags EVERY declaration the extractor can reach, so
 * a new field with a missed site fails here instead of in review. The rule it
 * encodes lives in the extract-ts-api.ts module comment.
 */
const EMIT_SITE_FIXTURE: Record<string, string> = {
  "mixin-base.ts": `
    export class MixinBase {
      /** @noRailsEquivalent PERMANENT */
      foreign(): void {}
    }
  `,
  "iface-base.ts": `
    export interface IfaceBase {
      /** @noRailsEquivalent PERMANENT */
      inherited(): void;
    }
  `,
  "emit-sites.ts": `
    import { MixinBase } from "./mixin-base.js";
    import type { IfaceBase } from "./iface-base.js";

    export class Widget {
      /** @noRailsEquivalent PERMANENT */
      constructor() {}

      /** @noRailsEquivalent PERMANENT */
      render(): void {}

      /** @noRailsEquivalent PERMANENT */
      get sizeRead(): number { return 1; }

      /** @noRailsEquivalent PERMANENT */
      set sizeWrite(value: number) {}

      /** @noRailsEquivalent PERMANENT */
      label: string = "";

      /** @noRailsEquivalent PERMANENT */
      static build(): void {}
    }

    /** @noRailsEquivalent PERMANENT */
    export function topLevel(): void {}

    /** @noRailsEquivalent PERMANENT */
    export function renameSource(): void {}
    export { renameSource as renamedExport };

    /** @noRailsEquivalent PERMANENT */
    export { renameSource as taggedAlias };

    /** @noRailsEquivalent PERMANENT */
    function shorthandRef(): void {}

    function aliasTarget(): void {}

    const NS = {
      /** @noRailsEquivalent PERMANENT */
      target: aliasTarget,
    };

    export const Registry = {
      /** @noRailsEquivalent PERMANENT */
      inline(): void {},
      shorthandRef,
      aliasRef: NS.target,
    };

    export namespace Locator {
      /** @noRailsEquivalent PERMANENT */
      export function findIt(): void {}

      /** @noRailsEquivalent PERMANENT */
      export const findConst = (): void => {};
    }

    export interface Quoting extends IfaceBase {
      /** @noRailsEquivalent PERMANENT */
      quoteAsync(value: unknown): Promise<string>;
    }

    export function Attributes(Base: typeof MixinBase) {
      class M extends Base {
        /** @noRailsEquivalent PERMANENT */
        constructor(...args: any[]) { super(...args); }

        /** @noRailsEquivalent PERMANENT */
        ownMember(): void {}
      }
      return M;
    }
  `,
};

interface EmitEntry {
  /** Container key, or `<fileFunctions>` for the per-file function list. */
  container: string;
  name: string;
  /** Does `collectTsFileNames` count this entry as the file's own surface? */
  counted: boolean;
  /** Did the declaration's `@noRailsEquivalent` tag reach this entry? */
  hasReason: boolean;
}

/**
 * Flatten every entry the extractor emitted for `file`, tagging each with the
 * counted-ness that decides whether it must carry declaration-derived
 * metadata. `collectTsFileNames` only exposes a per-file name Set, so the
 * filter is restated here for per-entry granularity; the drift that invites is
 * caught by the cross-check test below.
 */
function emitInventory(info: PackageInfo, file: string): EmitEntry[] {
  const out: EmitEntry[] = [];
  const push = (container: string, m: MethodInfo, _skipForeign: boolean): void => {
    const counted = m.internal !== true && !m.name.startsWith("_") && m.declaredIn === undefined;
    out.push({ container, name: m.name, counted, hasReason: m.noRailsEquivalent !== undefined });
  };
  for (const [key, c] of Object.entries({ ...info.classes, ...info.modules })) {
    if (c.file !== file) continue;
    const skipForeign = c.synthesizedMixin === true;
    for (const m of c.instanceMethods) push(key, m, skipForeign);
    for (const m of c.classMethods) push(key, m, skipForeign);
  }
  for (const m of info.fileFunctions?.[file] ?? []) push("<fileFunctions>", m, false);
  // Code-unit ordering, not localeCompare: the hand-written table below must
  // not shift with the host's collation.
  return out.sort((a, b) => {
    const ka = `${a.container}#${a.name}`;
    const kb = `${b.container}#${b.name}`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

/**
 * The pinned inventory. Every entry has a tagged declaration behind it and so
 * expects `hasReason: true`, except these:
 *
 * - `<fileFunctions>#Attributes` — the mixin factory, left untagged so an
 *   untagged counted site is represented too.
 * - `<fileFunctions>#aliasTarget` — `extractFileLocalHelpers` output, always
 *   `internal: true`, so uncounted; it carries no tag. `#shorthandRef` is the
 *   same shape tagged, and its receipt reaches the privates lane (RFC 0218).
 * - `<fileFunctions>#renamedExport` — an untagged `export { x as y }` alias
 *   drops the declaration's reason: the reason justifies the declared
 *   spelling, not the alias. `#taggedAlias` is the tagged form.
 */
const EMIT_SITE_INVENTORY: EmitEntry[] = [
  { container: "<fileFunctions>", name: "Attributes", counted: true, hasReason: false },
  { container: "<fileFunctions>", name: "aliasTarget", counted: false, hasReason: false },
  { container: "<fileFunctions>", name: "renameSource", counted: true, hasReason: true },
  { container: "<fileFunctions>", name: "renamedExport", counted: true, hasReason: false },
  { container: "<fileFunctions>", name: "shorthandRef", counted: false, hasReason: true },
  { container: "<fileFunctions>", name: "taggedAlias", counted: true, hasReason: true },
  { container: "<fileFunctions>", name: "topLevel", counted: true, hasReason: true },
  {
    container: "emit-sites.ts:Attributes__mixin",
    name: "constructor",
    counted: true,
    hasReason: true,
  },
  {
    container: "emit-sites.ts:Attributes__mixin",
    name: "foreign",
    counted: false,
    hasReason: false,
  },
  {
    container: "emit-sites.ts:Attributes__mixin",
    name: "ownMember",
    counted: true,
    hasReason: true,
  },
  { container: "emit-sites.ts:Locator", name: "findConst", counted: true, hasReason: true },
  { container: "emit-sites.ts:Locator", name: "findIt", counted: true, hasReason: true },
  { container: "emit-sites.ts:Quoting", name: "inherited", counted: false, hasReason: false },
  { container: "emit-sites.ts:Quoting", name: "quoteAsync", counted: true, hasReason: true },
  { container: "emit-sites.ts:Registry", name: "aliasRef", counted: true, hasReason: true },
  { container: "emit-sites.ts:Registry", name: "inline", counted: true, hasReason: true },
  { container: "emit-sites.ts:Registry", name: "shorthandRef", counted: true, hasReason: true },
  { container: "emit-sites.ts:Widget", name: "build", counted: true, hasReason: true },
  { container: "emit-sites.ts:Widget", name: "constructor", counted: true, hasReason: true },
  { container: "emit-sites.ts:Widget", name: "label", counted: true, hasReason: true },
  { container: "emit-sites.ts:Widget", name: "render", counted: true, hasReason: true },
  { container: "emit-sites.ts:Widget", name: "sizeRead", counted: true, hasReason: true },
  { container: "emit-sites.ts:Widget", name: "sizeWrite", counted: true, hasReason: true },
];

describe("extract-ts-api — MethodInfo emit-site inventory", () => {
  it("pins every emit site and whether declaration-derived metadata reaches it", () => {
    const info = extractFromFiles("/p", EMIT_SITE_FIXTURE);
    // Exact match, not a superset: a NEW emit site shows up as an unexpected
    // entry, and a field that misses an existing site flips `hasReason`.
    expect(emitInventory(info, "emit-sites.ts")).toEqual(EMIT_SITE_INVENTORY);
  });

  it("agrees with collectTsFileNames about which entries the file owns", () => {
    const info = extractFromFiles("/p", EMIT_SITE_FIXTURE);
    const file = "emit-sites.ts";
    const counted = new Set(
      emitInventory(info, file)
        .filter((e) => e.counted)
        .map((e) => e.name),
    );
    // The inventory covers MethodInfo emit sites only, so the extra-surface
    // set is exactly it plus the file's declaration names (the `__mixin`
    // pseudo-module's synthesized name is not one).
    const names = collectTsFileNames(
      file,
      Object.values(info.classes),
      Object.values(info.modules),
      info.fileFunctions?.[file],
    );
    expect(new Set([...names].filter((n) => !counted.has(n)))).toEqual(
      new Set(["Locator", "Quoting", "Registry", "Widget"]),
    );
    expect([...counted].filter((n) => !names.has(n))).toEqual([]);
  });
});

describe("extractFromProgram — a namespace nested inside a namespace", () => {
  // activesupport/lib/active_support/configurable.rb:28.
  const info = extractFromFiles("/p", {
    "configurable.ts": `
      export namespace Configurable {
        export namespace ClassMethods {
          export function config(): void {}
          export function configAccessor(...names: string[]): void {}
        }
        export function config(): void {}
      }
    `,
  });

  it("records the nested namespace as a file-level entity of its own", () => {
    const nested = info.modules["configurable.ts:ClassMethods"];
    expect(nested).toBeDefined();
    expect(nested.declaredAsNamespace).toBe(true);
    expect(nested.instanceMethods.map((m) => m.name).sort()).toEqual(["config", "configAccessor"]);
  });

  it("leaves the enclosing namespace holding only its own members", () => {
    expect(info.modules["configurable.ts:Configurable"].instanceMethods.map((m) => m.name)).toEqual(
      ["config"],
    );
  });
});

describe("extractFromProgram — the bodies of a namespace's members", () => {
  const info = extractFromFiles("/p", {
    "http-authentication.ts": `
      export namespace Basic {
        /** @missingRailsCall scheme — PERMANENT */
        export function authenticate(request: any, realm: string): unknown {
          if (hasBasicCredentials(request)) return decode(request, realm);
          return null;
        }
        export const decode = (request: any, realm: string): unknown => unescape(request);
        export const alias = authenticate;
      }
    `,
  });
  const member = (name: string) =>
    info.modules["http-authentication.ts:Basic"].instanceMethods.find((m) => m.name === name)!;

  it("records the calls, order, arguments, arms and receipts of a function", () => {
    const authenticate = member("authenticate");
    expect(authenticate.calls).toEqual(expect.arrayContaining(["hasBasicCredentials", "decode"]));
    expect(authenticate.callSeq).toEqual(["hasBasicCredentials", "decode"]);
    expect(authenticate.callArgs!.map((c) => c.name)).toEqual(["hasBasicCredentials", "decode"]);
    expect(authenticate.skeleton).toEqual(["if", "ref:hasBasicCredentials", "ref:decode"]);
    expect(authenticate.missingRailsCalls).toEqual(["scheme"]);
  });

  it("records them for a function-valued const, and none for one that names another", () => {
    expect(member("decode").callSeq).toEqual(["unescape"]);
    expect(member("alias").calls).toBeUndefined();
  });
});

describe("extractFromProgram — interface merged with a namespace of the same name", () => {
  const IFACE = `
    /** @noRailsEquivalent PERMANENT */
    export interface Locator {
      locate(gid: unknown): unknown;
    }
  `;
  const NAMESPACE = `
    export namespace Locator {
      export function use(name: string): void {}
    }
  `;

  const entry = (source: string): ClassInfo => {
    const info = extractFromFiles("/p", { "locator.ts": source });
    return info.modules["locator.ts:Locator"];
  };

  it("keeps the interface's metadata when the namespace is declared last", () => {
    const merged = entry(`${IFACE}\n${NAMESPACE}`);

    expect(merged.isInterface).toBe(true);
    expect(merged.noRailsEquivalent).toBe("PERMANENT");
    expect(merged.instanceMethods.map((m) => m.name).sort()).toEqual(["locate", "use"]);
    expect(merged.interfaceMembers).toEqual(["locate"]);
  });

  it("keeps the interface's metadata when the namespace is declared first", () => {
    const merged = entry(`${NAMESPACE}\n${IFACE}`);

    expect(merged.isInterface).toBe(true);
    expect(merged.noRailsEquivalent).toBe("PERMANENT");
    expect(merged.instanceMethods.map((m) => m.name).sort()).toEqual(["locate", "use"]);
    expect(merged.interfaceMembers).toEqual(["locate"]);
  });

  it("records the namespace half, which the interface-only kind exemption must not absolve", () => {
    expect(entry(`${IFACE}\n${NAMESPACE}`).declaredAsNamespace).toBe(true);
    expect(entry(`${NAMESPACE}\n${IFACE}`).declaredAsNamespace).toBe(true);
    expect(entry(IFACE).declaredAsNamespace).toBeUndefined();
  });

  it("records an `export * as` binding of the name over an existing entry", () => {
    const info = extractFromFiles("/p", {
      "other.ts": `export function use(name: string): void {}`,
      "locator.ts": `${IFACE}\nexport * as Locator from "./other.js";`,
    });
    const merged = info.modules["locator.ts:Locator"];
    expect(merged.declaredAsNamespace).toBe(true);
    // The existing entry's members survive — the re-export only adds the
    // namespace binding, it does not replace the interface.
    expect(merged.instanceMethods.map((m) => m.name)).toEqual(["locate"]);
    expect(merged.isInterface).toBe(true);
  });
});

describe("@missingRailsCall extraction", () => {
  it("records the tagged calls on a class method", () => {
    const cls = extractFromSource(`
      export class Foo {
        /**
         * Prose.
         * @missingRailsCall synchronize — PERMANENT
         */
        bar(): void {}
      }
    `);
    expect(cls.instanceMethods[0].missingRailsCalls).toEqual(["synchronize"]);
  });

  it("records a tag written as a one-line comment", () => {
    const cls = extractFromSource(`
      export class Foo {
        /** @missingRailsCall synchronize — PERMANENT */
        bar(): void {}
      }
    `);
    expect(cls.instanceMethods[0].missingRailsCalls).toEqual(["synchronize"]);
  });

  it("leaves an untagged method's missingRailsCalls undefined", () => {
    const cls = extractFromSource(`
      export class Foo {
        /** Prose. */
        bar(): void {}
      }
    `);
    expect(cls.instanceMethods[0].missingRailsCalls).toBeUndefined();
  });

  it("does not leak a tag from the preceding method", () => {
    const cls = extractFromSource(`
      export class Foo {
        /**
         * @missingRailsCall synchronize — PERMANENT
         */
        bar(): void {}
        baz(): void {}
      }
    `);
    expect(cls.instanceMethods[1].missingRailsCalls).toBeUndefined();
  });

  it("throws on a bare tag (the empty-reason contract)", () => {
    expect(() =>
      extractFromSource(`
      export class Foo {
        /**
         * @missingRailsCall synchronize
         */
        bar(): void {}
      }
    `),
    ).toThrow(/needs a reason/);
  });

  it("reads a renamed export's own tags instead of the declaration's", () => {
    const info = extractFromFiles("/p", {
      "registry.ts": `
        /**
         * @missingRailsCall each — PERMANENT
         */
        function registerModelClass(): void {}

        /**
         * @missingRailsCall first — PERMANENT
         */
        export { registerModelClass as registerModel };
      `,
    });
    const fns = fileFunctionsOf(info, "registry.ts");
    expect(fns.find((f) => f.name === "registerModel")!.missingRailsCalls).toEqual(["first"]);
  });
});

const nativeForms = (m: MethodInfo): Set<string> =>
  partitionNegatedCalls(m.calls ?? []).nativeForms;

describe("typed merge! credit", () => {
  const forms = (body: string): Set<string> =>
    nativeForms(
      extractFromFiles("/p", {
        "foo.ts": `export class Foo {
          m(xs: [{ ok(): boolean; v(): unknown }], h: { a?: number }, o: { a?: number }) { ${body} }
        }`,
      }).classes["foo.ts:Foo"].instanceMethods.find((m) => m.name === "m")!,
    );

  it("credits merge!@typed only for one plain-object source", () => {
    expect(forms(`Object.assign(h, o);`).has("merge!@typed")).toBe(true);
    expect(forms(`Object.assign(h);`).has("merge!@typed")).toBe(false);
    expect(forms(`Object.assign(h, xs);`).has("merge!@typed")).toBe(false);
  });
});

describe("typed first credit", () => {
  const forms = (body: string): Set<string> =>
    nativeForms(
      extractFromFiles("/p", {
        "foo.ts": `class Container extends Array<string> {}
        export class Foo {
          m(c: Container, h: { 0: string }) { ${body} }
        }`,
      }).classes["foo.ts:Foo"].instanceMethods.find((m) => m.name === "m")!,
    );

  it("credits first@typed on a class extending Array", () => {
    expect(forms(`return c[0] ?? null;`).has("first@typed")).toBe(true);
    expect(forms(`return h[0] ?? null;`).has("first@typed")).toBe(false);
  });
});

describe("typed chop credit", () => {
  const forms = (body: string): Set<string> =>
    nativeForms(
      extractFromFiles("/p", {
        "foo.ts": `export class Foo {
          m(unit: "days" | "hours", s: string, crlf: "a\\r\\n") { ${body} }
        }`,
      }).classes["foo.ts:Foo"].instanceMethods.find((m) => m.name === "m")!,
    );

  it("credits chop@typed only on a literal union that cannot end in CRLF", () => {
    expect(forms(`return unit.slice(0, -1);`).has("chop@typed")).toBe(true);
    expect(forms(`return s.slice(0, -1);`).has("chop@typed")).toBe(false);
    expect(forms(`return crlf.slice(0, -1);`).has("chop@typed")).toBe(false);
  });
});

describe("typed fetch credit", () => {
  const forms = (body: string): Set<string> =>
    nativeForms(
      extractFromFiles("/p", {
        "foo.ts": `export class Foo {
          m(h: { a: number; b: unknown }, u: Record<string, unknown>) { ${body} }
        }`,
      }).classes["foo.ts:Foo"].instanceMethods.find((m) => m.name === "m")!,
    );

  it("credits fetch@typed only where the read cannot be undefined", () => {
    expect(forms(`return Object.hasOwn(h, "a") ? h.a : 0;`).has("fetch@typed")).toBe(true);
    expect(forms(`return Object.hasOwn(h, "b") ? h.b : 0;`).has("fetch@typed")).toBe(false);
    expect(forms(`return Object.hasOwn(u, "a") ? u.a : 0;`).has("fetch@typed")).toBe(false);
  });

  it("credits a read asserted to a defined type", () => {
    expect(forms(`return Object.hasOwn(h, "a") ? (h.a as number) : 0;`).has("fetch@typed")).toBe(
      true,
    );
  });

  it("judges an asserted read at its declared type", () => {
    expect(forms(`return Object.hasOwn(h, "b") ? (h.b as string) : "";`).has("fetch@typed")).toBe(
      false,
    );
  });
});

describe("a native hash form credits the Hash call it ports", () => {
  const credited = (
    rubyCall: string,
    body: string,
    kinds: string[],
    names: string[] | undefined,
  ): boolean => {
    const cls = extractFromSource(
      `class Foo {
        options: Record<string, unknown> = {};
        other: Record<string, unknown> = {};
        m(options: Record<string, unknown>, other: Record<string, unknown>) { ${body} }
      }`,
    );
    const m = cls.instanceMethods.find((m) => m.name === "m")!;
    return !significantCallsForReceivers(
      { [rubyCall]: kinds },
      undefined,
      nativeForms(m),
      names === undefined ? undefined : { [rubyCall]: names },
    ).has(rubyCall);
  };

  it("credits options.key?(:x) from a membership test on options only", () => {
    for (const call of ["key?", "has_key?"]) {
      expect(credited(call, `return "x" in options;`, ["local"], ["options"])).toBe(true);
      expect(credited(call, `return Object.hasOwn(options, "x");`, ["hash"], ["options"])).toBe(
        true,
      );
      expect(credited(call, `return options.x !== undefined;`, ["local"], ["options"])).toBe(false);
      expect(credited(call, `return "x" in other;`, ["local"], ["options"])).toBe(false);
      expect(credited(call, `return "x" in options;`, ["self"], undefined)).toBe(false);
    }
  });

  it("credits @options.key?(:x) from a membership test on this.options only", () => {
    expect(credited("key?", `return "x" in this.options;`, ["ivar"], ["@options"])).toBe(true);
    expect(credited("key?", `return "x" in this.other;`, ["ivar"], ["@options"])).toBe(false);
    expect(credited("key?", `return "x" in this._options;`, ["ivar"], ["@options"])).toBe(true);
    expect(credited("key?", `return "x" in this._options;`, ["local"], ["options"])).toBe(false);
  });

  it("credits no key? for a feature probe on another value", () => {
    expect(credited("key?", `return "then" in other;`, ["local"], ["options"])).toBe(false);
    expect(credited("key?", `return "x" in options;`, ["expr"], ["?"])).toBe(false);
  });

  it("credits include? / member? only where every site is a proven hash", () => {
    for (const call of ["include?", "member?"]) {
      expect(credited(call, `return "x" in options;`, ["hash"], ["options"])).toBe(true);
      expect(credited(call, `return "x" in options;`, ["local"], ["options"])).toBe(false);
      expect(credited(call, `return "x" in options;`, ["hash", "ivar"], ["options"])).toBe(false);
      expect(credited(call, `return "x" in options;`, ["array"], undefined)).toBe(false);
      expect(credited(call, `return "x" in other;`, ["hash"], ["options"])).toBe(false);
    }
  });

  it("credits options.delete(:x) from a delete on options only", () => {
    expect(credited("delete", `delete options.x;`, ["local"], ["options"])).toBe(true);
    expect(credited("delete", `delete this.options[other.k];`, ["ivar"], ["@options"])).toBe(true);
    expect(credited("delete", `options.x = undefined;`, ["local"], ["options"])).toBe(false);
    expect(credited("delete", `delete other.x;`, ["local"], ["options"])).toBe(false);
    for (const kind of ["self", "const", "array", "string"]) {
      expect(credited("delete", `delete options.x;`, ["local", kind], ["options"])).toBe(false);
    }
  });

  it("credits merge! / update from an Object.assign onto the receiver only", () => {
    for (const call of ["merge!", "update"]) {
      expect(credited(call, `Object.assign(options, other);`, ["local"], ["options"])).toBe(true);
      expect(credited(call, `Object.assign(this.options, other);`, ["ivar"], ["@options"])).toBe(
        true,
      );
      expect(credited(call, `Object.assign(other, options);`, ["local"], ["options"])).toBe(false);
      expect(credited(call, `return { ...options, ...other };`, ["local"], ["options"])).toBe(
        false,
      );
      expect(credited(call, `Object.assign(options, other);`, ["self"], undefined)).toBe(false);
      expect(credited(call, `Object.assign(options, other);`, ["const"], ["options"])).toBe(false);
    }
  });

  it("credits options.merge(other) from a spread of options only", () => {
    expect(credited("merge", `return { ...options, ...other };`, ["local"], ["options"])).toBe(
      true,
    );
    expect(credited("merge", `return { ...other };`, ["local"], ["options"])).toBe(false);
    expect(credited("merge", `return { ...options };`, ["local"], ["options"])).toBe(false);
    expect(credited("merge", `return { ...options, a: 1 };`, ["local"], ["options"])).toBe(true);
    expect(credited("merge", `return { ...other, ...options };`, ["local"], ["options"])).toBe(
      false,
    );
    expect(credited("merge", `return { a: 1, ...options };`, ["local"], ["options"])).toBe(false);
    expect(credited("merge", `return { a: 1, b: options };`, ["local"], ["options"])).toBe(false);
  });

  it("flags a bare merge(other) beside a spread", () => {
    expect(credited("merge", `return { ...options, ...other };`, ["self"], undefined)).toBe(false);
    expect(
      credited("merge", `return { ...options, ...other };`, ["local", "self"], ["options"]),
    ).toBe(false);
  });

  it("flags relation.merge(other) on an ivar or expr receiver beside a spread", () => {
    const body = `return { ...options, ...other };`;
    expect(credited("merge", body, ["ivar"], ["@relation"])).toBe(false);
    expect(credited("merge", body, ["expr"], ["relation"])).toBe(false);
    expect(credited("merge", body, ["expr"], ["?"])).toBe(false);
    expect(credited("merge", body, ["const"], ["options"])).toBe(false);
  });

  it("credits options.each_pair from a loop over Object.entries(options) only", () => {
    const loop = (over: string): string => `for (const [k, v] of ${over}) use(k, v);`;
    expect(credited("each_pair", loop("Object.entries(options)"), ["local"], ["options"])).toBe(
      true,
    );
    expect(
      credited("each_pair", loop("Object.entries(this.options)"), ["ivar"], ["@options"]),
    ).toBe(true);
    expect(
      credited(
        "each_pair",
        `for (const k of Object.keys(options)) use(k);`,
        ["local"],
        ["options"],
      ),
    ).toBe(false);
    expect(credited("each_pair", loop("Object.entries(other)"), ["local"], ["options"])).toBe(
      false,
    );
    expect(credited("each_pair", loop("Object.entries(options)"), ["self"], undefined)).toBe(false);
    expect(credited("each_pair", loop("Object.entries(options)"), ["const"], ["options"])).toBe(
      false,
    );
  });
});

describe("native element access as the port of Hash#[] / Hash#[]=", () => {
  const method = (body: string): MethodInfo =>
    extractFromSource(
      `class Foo { m(h: Record<string, unknown>, k: string, v: unknown) { ${body} } }`,
    ).instanceMethods.find((m) => m.name === "m")!;

  it("records a read as the ref:get token Ruby records for h[k], and no call", () => {
    expect(method(`return use(h[k]);`).skeleton).toEqual(["ref:use", "ref:get"]);
    expect(method(`return use(h[k]);`).calls).toEqual(["@invoked:use", "use"]);
    expect(method(`return use(hashAref(h, k));`).skeleton).toEqual(["ref:use", "ref:hashAref"]);
    expect(method(`return use(h.k);`).skeleton).toEqual(["ref:use", "ref:k"]);
  });

  it("records a write as assign:computed, and no call", () => {
    expect(method(`h[k] = v;`).skeleton).toEqual(["assign:computed"]);
    expect(method(`h[k] = v;`).calls).toBeUndefined();
    expect(method(`hashAset(h, k, v);`).skeleton).toEqual(["ref:hashAset"]);
    expect(method(`h.k = v;`).skeleton).toBeUndefined();
  });

  it("leaves no ref:get in a body that drops the read", () => {
    expect(method(`return use(k);`).skeleton).toEqual(["ref:use"]);
  });

  it("describes an element read argument as opaque, as Ruby describes h[k]", () => {
    expect(method(`use(h[k]);`).callArgs![0].args).toEqual(["?"]);
    expect(method(`use(hashAref(h, k));`).callArgs![0].args).toEqual(["call:hashAref"]);
    expect(method(`use(h.k);`).callArgs![0].args).toEqual(["call:k"]);
  });

  it("describes a native form argument as the Ruby call it spells", () => {
    expect(method(`use(xs.filter((x) => x != null));`).callArgs![0].args).toEqual(["call:compact"]);
    expect(method(`use(Math.trunc(n));`).callArgs![0].args).toEqual(["call:toI"]);
  });
});

describe("callArgs", () => {
  const site = (source: string, method = "create"): CallSite[] =>
    extractFromSource(source).instanceMethods.find((m) => m.name === method)!.callArgs!;

  it("drops the module, Ruby's receiver, from a const family call", () => {
    expect(
      site(`class Foo { create(mod: any, name: string) { return constGet(mod, name); } }`).find(
        (s) => s.name === "constGet",
      )?.args,
    ).toEqual(["id:name"]);
  });

  it("records a native hash form's key as an @in / @delete site (RFC 0190)", () => {
    expect(
      site(
        `class Foo {
          create(options: any, key: string) {
            if ("public" in options) delete options.public;
            delete this.env["etag"];
            delete options[key];
            Object.assign(options, { a: 1 });
          }
        }`,
      ).filter((s) => s.name.startsWith("@")),
    ).toEqual([
      { name: "@in", args: ["str:public"], flags: [], recv: "id:options" },
      { name: "@delete", args: ["str:public"], flags: [], recv: "id:options" },
      { name: "@delete", args: ["str:etag"], flags: [], recv: "id:env" },
      { name: "@delete", args: ["id:key"], flags: [], recv: "id:options" },
    ]);
    expect(
      site(`class Foo { create(h: any, k: string) { return Object.hasOwn(h, k); } }`).map((s) => [
        s.name,
        s.args,
      ]),
    ).toEqual([
      ["@in", ["id:k"]],
      ["hasOwn", ["id:h", "id:k"]],
    ]);
    expect(
      site(
        `class Foo {
          #priv = 1;
          create(h: any) {
            return Object.prototype.hasOwnProperty.call(h, "k") || #priv in h;
          }
        }`,
      ).filter((s) => s.name.startsWith("@")),
    ).toEqual([
      { name: "@in", args: ["str:k"], flags: [], recv: "id:h" },
      { name: "@in", args: ["?"], flags: [], recv: "id:h" },
    ]);
  });

  it("records a call's own receiver, but not a namespace qualifier", () => {
    expect(
      site(
        `class Foo {
          create() {
            this.instrumenter.instrument(name, payload);
            conn.toSql(manager);
            Inflector.camelize(name);
            pluralize(name, 2);
          }
        }`,
      ),
    ).toEqual([
      { name: "instrument", args: ["id:name", "id:payload"], flags: [], recv: "id:instrumenter" },
      { name: "toSql", args: ["id:manager"], flags: [], recv: "id:conn" },
      { name: "camelize", args: ["id:name"], flags: [] },
      { name: "pluralize", args: ["id:name", "num:2"], flags: [] },
    ]);
  });

  it("describes an X.prototype argument as X", () => {
    expect(
      site(
        `class Foo {
          create() {
            prepend(UniquenessValidator.prototype, EncryptedUniquenessValidator);
          }
        }`,
      ),
    ).toEqual([
      {
        name: "prepend",
        args: ["const:UniquenessValidator", "const:EncryptedUniquenessValidator"],
        flags: [],
      },
    ]);
  });

  it("drops a thrown construction so the real construction pairs", () => {
    expect(
      site(
        `class Foo {
          create() {
            if (!key) throw new ActiveRecordEncryptionError("key missing");
            return new Cipher(CIPHER_TYPE);
          }
        }`,
      ),
    ).toEqual([{ name: "constructor", args: ["const:CIPHER_TYPE"], flags: [], newOf: "Cipher" }]);
  });

  it("reads new Enumerable(x).m(...) as a site on receiver x", () => {
    expect(
      site(
        `import { Enumerable } from "@blazetrails/ruby-compat";
        class Foo {
          create() {
            return new Enumerable(xs).eachSlice(2, fn);
          }
        }`,
      ),
    ).toEqual([{ name: "eachSlice", args: ["num:2", "id:fn"], flags: [], recv: "id:xs" }]);
  });

  it("describes Symbol.for as the Symbol of that name, and a string as a String", () => {
    const sites = site(
      `class Foo {
        create() {
          return this.tag(Symbol.for("a%b"), "a", { type: Symbol.for("c") }, Symbol.for(name));
        }
      }`,
    );
    const args = sites?.find((s) => s.name === "tag")?.args;
    expect(args?.slice(0, 3)).toEqual(["sym:a%25b", "str:a", "kwargs{type=sym:c}"]);
    expect(args?.[3]).not.toMatch(/^sym:/);
  });

  it("names an rbFSend argument by the method it sends", () => {
    const sites = site(
      `class Foo {
        create() {
          return sprintf("%06d", rbFSend(value, "usec"));
        }
      }`,
    );
    expect(sites?.find((s) => s.name === "sprintf")?.args).toEqual(["str:%2506d", "call:usec"]);
  });

  it("keeps a construction nested inside a thrown expression", () => {
    expect(
      site(
        `class Foo {
          create() {
            throw wrap(new Cipher(CIPHER_TYPE));
          }
        }`,
      ),
    ).toEqual([
      { name: "wrap", args: ["call:constructor"], flags: [] },
      { name: "constructor", args: ["const:CIPHER_TYPE"], flags: [], newOf: "Cipher" },
    ]);
  });

  it("escapes a descriptor delimiter inside a string value", () => {
    expect(
      site(
        `class Foo {
          create() {
            this.injectJoin(list, collector, ", ");
            this.toSentence({ lastWordConnector: ", or ", sep: "a=b{c}d" });
          }
        }`,
      ),
    ).toEqual([
      { name: "injectJoin", args: ["id:list", "id:collector", "str:%2C "], flags: [] },
      {
        name: "toSentence",
        args: ["kwargs{lastWordConnector=str:%2C or ,sep=str:a%3Db%7Bc%7Dd}"],
        flags: [],
      },
    ]);
  });

  it("records one entry per syntactic call site, in source order", () => {
    const sites = site(
      `class Foo {
        create() {
          this.build(1);
          this.save();
        }
      }`,
    );
    expect(sites).toEqual([
      { name: "build", args: ["num:1"], flags: [] },
      { name: "save", args: [], flags: [] },
    ]);
  });

  it("records a nested call as its own site, by name in the outer argument list", () => {
    // Two sites, not three: the recorder is terminal, so the outer site is
    // emitted once and the inner one is reached through the arguments.
    expect(
      site(
        `class Foo {
          create() {
            foo(bar(1));
          }
        }`,
      ),
    ).toEqual([
      { name: "foo", args: ["call:bar"], flags: [] },
      { name: "bar", args: ["num:1"], flags: [] },
    ]);
  });

  it("emits no entry for a property read, so a read and a call differ", () => {
    const read = site(
      `class Foo {
        create() {
          this.foo;
        }
      }`,
    );
    const called = site(
      `class Foo {
        create() {
          this.foo();
        }
      }`,
    );
    expect(read).toBeUndefined();
    expect(called).toEqual([{ name: "foo", args: [], flags: [] }]);
  });

  it("describes each literal argument form of the shared grammar", () => {
    expect(
      site(
        `class Foo {
          create(value: unknown) {
            this.visit(value, 1, "s", true, false, null, undefined, Klass, this.name, o.left);
          }
        }`,
      ),
    ).toEqual([
      {
        name: "visit",
        args: [
          "id:value",
          "num:1",
          "str:s",
          "bool:true",
          "bool:false",
          "nil",
          "nil",
          "const:Klass",
          "id:name",
          "call:left",
        ],
        flags: [],
      },
    ]);
  });

  it("describes an object literal as kwargs, including shorthand and nesting", () => {
    expect(
      site(
        `class Foo {
          create(scope: unknown) {
            this.visit({ scope, action: "dump", nested: { deep: 1 } });
          }
        }`,
      ),
    ).toEqual([
      {
        name: "visit",
        args: ["kwargs{scope=id:scope,action=str:dump,nested=kwargs{deep=num:1}}"],
        flags: [],
      },
    ]);
  });

  it("describes an object spread as the double-splat, flagging the site", () => {
    // extract-ruby-api.rb#describe_kwargs (:2495-2508) reads `:assoc_splat`
    // (`**opts`) as `**splat` and flags the site; `{ ...opts }` is the same
    // thing on this side, alone or beside ordinary keys.
    expect(
      site(
        `class Foo {
          create(opts: object) {
            this.visit({ ...opts });
            this.visit({ a: 1, ...opts });
          }
        }`,
      ),
    ).toEqual([
      { name: "visit", args: ["kwargs{**splat}"], flags: ["splat"] },
      { name: "visit", args: ["kwargs{a=num:1,**splat}"], flags: ["splat"] },
    ]);
  });

  it("flags a product of literals and identifiers with its factors", () => {
    const sites = site(
      `class Foo {
        create(counter: number) {
          return new Promise((resolve) => setTimeout(resolve, 0.1 * counter * 1000));
        }
      }`,
    );
    const timer = sites.find((s) => s.name === "setTimeout")!;
    expect(timer.args).toEqual(["id:resolve", "binop:*"]);
    expect(timer.flags).toContain("product=num:0.1*id:counter*num:1000");
  });

  it("describes a non-keyword or empty object literal as the opaque hash", () => {
    const sites = site(
      `class Foo {
        create(key: string) {
          this.visit({});
          this.visit({ [key]: 1 });
          this.visit({ "a-b": 1 });
        }
      }`,
    );
    expect(sites.map((s) => s.args)).toEqual([["hash"], ["hash"], ["hash"]]);
  });

  it("emits the opaque descriptors for the forms the two languages cannot agree on", () => {
    const sites = site(
      `class Foo {
        create(a: number, b: number) {
          this.visit([1, 2]);
          this.visit(\`x\${a}\`);
          this.visit(a + b);
          this.visit(!a);
          this.visit(a ? b : a);
        }
      }`,
    );
    expect(sites.map((s) => s.args)).toEqual([
      ["array"],
      ["str-interp"],
      ["binop:+"],
      ["unary:!id:a"],
      ["ternary"],
    ]);
  });

  it("folds a negated numeric argument into its value", () => {
    const sites = site(
      `class Foo {
        create(a: number) {
          this.visit(-1);
          this.visit(-2.5);
          this.visit(-Infinity);
          this.visit(-a);
        }
      }`,
    );
    expect(sites.map((s) => s.args)).toEqual([
      ["num:-1"],
      ["num:-2.5"],
      ["unary:-const:Infinity"],
      ["unary:-id:a"],
    ]);
  });

  it("flags an optional call, and reads superMethod(...)'s own call as super", () => {
    const sites = site(
      `class Foo {
        create(a: any) {
          a?.visit(1);
          a.accept?.(1);
          a.b?.c.render(1);
          superMethod(this, "create")?.();
          Foo.superMethod(this, "create")();
        }
      }`,
    );
    expect(
      sites
        .filter((s) => s.name !== "superMethod")
        .map((s) => [s.name, s.flags.includes("optional")]),
    ).toEqual([
      ["visit", true],
      ["accept", true],
      ["render", false],
      ["super", true],
      ["super", false],
    ]);
  });

  it("flags a spread argument and a callback, and drops the callback from the list", () => {
    expect(
      site(
        `class Foo {
          create(args: unknown[]) {
            this.visit(1, ...args);
            this.each((x) => this.save(x));
          }
        }`,
      ),
    ).toEqual([
      { name: "visit", args: ["num:1", "*splat"], flags: ["splat"] },
      { name: "each", args: [], flags: ["block"] },
      { name: "save", args: ["id:x"], flags: [] },
    ]);
  });

  it("drops a `block(fn)` marked block-pass from the list, like a bare callback", () => {
    expect(
      site(
        `import { block, mergeBang } from "@blazetrails/ruby-compat";
        class Foo {
          create(other: unknown) {
            mergeBang(this.data, other, block((_key: string, left: unknown) => left));
          }
        }`,
      ),
    ).toEqual([
      {
        name: "mergeBang",
        args: ["id:data", "id:other"],
        flags: ["block"],
        rubyCompat: "mergeBang",
      },
      { name: "block", args: [], flags: ["block"], rubyCompat: "block" },
    ]);
  });

  it("records the ruby-compat export a bare callee binds to, and not a method call's", () => {
    expect(
      site(
        `import { merge as hashMerge } from "@blazetrails/ruby-compat";
        class Foo {
          create(other: unknown) {
            hashMerge(this.options, other);
            this.relation.merge(other);
          }
        }`,
      ),
    ).toEqual([
      { name: "hashMerge", args: ["id:options", "id:other"], flags: [], rubyCompat: "merge" },
      { name: "merge", args: ["id:other"], flags: [], recv: "id:relation" },
    ]);
  });

  it("keeps a same-named local `block(fn)` argument, which carries no mark", () => {
    expect(
      site(
        `class Foo {
          create(block: (fn: unknown) => unknown) {
            this.freezeTime(block((duration: number) => duration));
          }
        }`,
      ),
    ).toEqual([
      { name: "freezeTime", args: ["call:block"], flags: [] },
      { name: "block", args: [], flags: ["block"] },
    ]);
  });

  it("records `new Foo(...)` as constructor, matching the Ruby `new` mapping", () => {
    expect(
      site(
        `class Foo {
          create() {
            this.visit(new Node(1));
          }
        }`,
      ),
    ).toEqual([
      { name: "visit", args: ["call:constructor"], flags: [] },
      { name: "constructor", args: ["num:1"], flags: [], newOf: "Node" },
    ]);
  });

  it("describes X.call(this, ...) in argument position as the dispatched identifier", () => {
    // activemodel/attribute-methods.ts spells Rails'
    // `generated_attribute_methods` (attribute_methods.rb:212) as
    // `generatedAttributeMethods.call(this)` — the `this`-typed mixin idiom.
    // Naming it `call:call` here could never pair with the Ruby descriptor.
    expect(
      site(
        `class Foo {
          create() {
            this.batch(generatedAttributeMethods.call(this), 1);
            this.batch(helper.apply(this, [1]));
            this.batch(fn.call(other));
          }
        }`,
      ),
    ).toEqual([
      { name: "batch", args: ["call:generatedAttributeMethods", "num:1"], flags: [] },
      { name: "call", args: ["id:this"], flags: [], recv: "id:generatedAttributeMethods" },
      { name: "batch", args: ["call:helper"], flags: [] },
      { name: "apply", args: ["id:this", "array"], flags: [], recv: "id:helper" },
      { name: "batch", args: ["call:call"], flags: [] },
      { name: "call", args: ["id:other"], flags: [], recv: "id:fn" },
    ]);
  });

  it("unwraps await / as / non-null / parenthesized wrappers to the inner expression", () => {
    expect(
      site(
        `class Foo {
          async create(value: unknown) {
            this.visit(await this.load(), (value as string), value!);
          }
        }`,
      ),
    ).toEqual([
      { name: "visit", args: ["call:load", "id:value", "id:value"], flags: [] },
      { name: "load", args: [], flags: [] },
    ]);
  });

  it("walks the receiver before the site it receives, matching the Ruby order", () => {
    expect(
      site(
        `class Foo {
          create() {
            this.klass().unscoped(1);
          }
        }`,
      ),
    ).toEqual([
      { name: "klass", args: [], flags: [] },
      { name: "unscoped", args: ["num:1"], flags: [], recv: "call:klass" },
    ]);
  });

  it("records sites for a bare super call and a file-level function", () => {
    const cls = extractFromSource(
      `class Foo extends Bar {
        constructor(a: number) {
          super(a);
        }
      }`,
    );
    const ctor = cls.instanceMethods.find((m) => m.name === "constructor")!;
    expect(ctor.callArgs).toEqual([{ name: "super", args: ["id:a"], flags: [] }]);

    const info = extractFromFiles("/p", {
      "quoting.ts": `
        export function quote(value: unknown): string {
          return quoteString(typeCast(value));
        }
      `,
    });
    expect(fileFunctionsOf(info, "quoting.ts").find((f) => f.name === "quote")!.callArgs).toEqual([
      { name: "quoteString", args: ["call:typeCast"], flags: [] },
      { name: "typeCast", args: ["id:value"], flags: [] },
    ]);
  });

  it("records sites for an object-literal member and a get accessor", () => {
    const [member] = objectLiteralMethods(
      `export const ClassMethods = {
        create() {
          this.save(1);
        },
      };`,
    );
    expect(member.callArgs).toEqual([{ name: "save", args: ["num:1"], flags: [] }]);

    const cls = extractFromSource(
      `class Foo {
        get scope() {
          return this.build("x");
        }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "scope")!.callArgs).toEqual([
      { name: "build", args: ["str:x"], flags: [] },
    ]);
  });

  it("drops a site whose name the Ruby extractor's own filter would drop", () => {
    // extract-ruby-api.rb#call_site_name never emits a site whose name does not
    // start with a lowercase letter, so recording one here would be a TS-only
    // site that can never pair.
    expect(
      site(
        `class Foo {
          create() {
            this._private(1);
            Klass(2);
            this.save(3);
          }
        }`,
      ),
    ).toEqual([
      { name: "_private", args: ["num:1"], flags: ["underscored"] },
      { name: "save", args: ["num:3"], flags: [] },
    ]);
  });

  it("records sites for a file-local private helper, both declaration forms", () => {
    const info = extractFromFiles("/p", {
      "quoting.ts": `
        export function quote(value: unknown): string {
          return helper(value) + arrowHelper(value);
        }
        function helper(value: unknown): string {
          return where(value);
        }
        const arrowHelper = (value: unknown): string => where(value, 1);
      `,
    });
    const fns = fileFunctionsOf(info, "quoting.ts");
    expect(fns.find((f) => f.name === "helper")!.callArgs).toEqual([
      { name: "where", args: ["id:value"], flags: [] },
    ]);
    expect(fns.find((f) => f.name === "arrowHelper")!.callArgs).toEqual([
      { name: "where", args: ["id:value", "num:1"], flags: [] },
    ]);
  });

  it("emits no descriptor outside the vocabulary the Ruby extractor shares", () => {
    // The other half of the extractor-skew vocabulary pin
    // (extractor-skew.test.ts): a descriptor spelling invented on one side only
    // stops matching silently, so every descriptor the TS extractor can produce
    // has to be one extract-ruby-api.rb#describe_arg also produces.
    const shared = new Set<string>(CALL_ARG_DESCRIPTOR_VOCABULARY);
    const kindOf = (desc: string): string => {
      if (desc.startsWith("kwargs{")) return "kwargs{";
      if (desc.startsWith("unary:")) return "unary:";
      const colon = desc.indexOf(":");
      return colon === -1 ? desc : desc.slice(0, colon + 1);
    };
    const sites = site(
      `class Foo {
        create(a: number, b: number, xs: unknown[], scope: unknown) {
          this.visit(a, 1, "s", true, false, null, undefined, Klass, this.name, o.left);
          this.visit({ scope, nested: { deep: 1 } }, {}, [1], \`x\${a}\`);
          this.visit(a + b, !a, a ? b : a, ...xs, new Node(), this.load(), /re/);
          this.each((x) => x);
        }
      }`,
    );
    const kinds = [...new Set(sites.flatMap((s) => s.args).map(kindOf))];
    expect(kinds.filter((k) => k !== "?" && !shared.has(k))).toEqual([]);
    const flags = [...new Set(sites.flatMap((s) => s.flags))];
    expect(flags.filter((f) => !shared.has(f))).toEqual([]);
  });

  it("spells a site the same way the calls stream does", () => {
    // The site name is RAW on both sides (Ruby leaves `new` / snake_case; §2
    // normalization is the comparator's job), so what "raw" means here is
    // whatever `calls` already records — the two TS streams must not diverge.
    const cls = extractFromSource(
      `class Foo {
        create() {
          this.buildRecord(1);
          new Node(2);
          super.save();
        }
      }`,
    );
    const create = cls.instanceMethods.find((m) => m.name === "create")!;
    expect(create.callArgs!.map((s) => s.name)).toEqual(create.callSeq);
  });

  it("leaves the existing calls stream unchanged", () => {
    const cls = extractFromSource(
      `class Foo {
        create() {
          this.build(1);
          this.save();
        }
      }`,
    );
    const create = cls.instanceMethods.find((m) => m.name === "create")!;
    expect(create.calls).toEqual(["@invoked:build", "@invoked:save", "build", "save"]);
    expect(create.callSeq).toEqual(["build", "save"]);
  });
});

describe("declaringFile (RFC 0126)", () => {
  const SRC = "/repo/packages/activerecord/lib";

  // Only `getSourceFile().fileName` and which declaration is picked matter, so
  // a stub says exactly what the checker would hand back.
  const symbolAt = (fileName: string, valueDeclaration = true) => {
    const decl = { getSourceFile: () => ({ fileName }) } as unknown as ts.Declaration;
    return (valueDeclaration
      ? { valueDeclaration: decl }
      : { declarations: [decl] }) as unknown as ts.Symbol;
  };

  it("returns a bare src-relative path for a symbol declared in this package", () => {
    expect(declaringFile(symbolAt(`${SRC}/model.ts`), SRC)).toBe("model.ts");
    expect(
      declaringFile(symbolAt(`${SRC}/connection-adapters/abstract/schema-statements.ts`), SRC),
    ).toBe("connection-adapters/abstract/schema-statements.ts");
    expect(declaringFile(symbolAt(`${SRC}/type/text.ts`), SRC)).toBe("type/text.ts");
  });

  it("falls back to the first declaration when there is no value declaration", () => {
    expect(declaringFile(symbolAt(`${SRC}/model.ts`, false), SRC)).toBe("model.ts");
  });

  it("qualifies another workspace package by name, from its src or its dist", () => {
    // `AR::Base extends AM::Model` resolves through activemodel's built
    // `.d.ts`; both spellings must name the SAME manifest path, because that is
    // what `resolveEntityByDeclaringFile` matches a candidate's `file` against.
    expect(declaringFile(symbolAt("/repo/packages/activemodel/lib/model.ts"), SRC)).toBe(
      "pkg:activemodel:model.ts",
    );
    expect(declaringFile(symbolAt("/repo/packages/activemodel/dist/model.d.ts"), SRC)).toBe(
      "pkg:activemodel:model.ts",
    );
    expect(declaringFile(symbolAt("/repo/packages/arel/dist/nodes/binary.d.ts"), SRC)).toBe(
      "pkg:arel:nodes/binary.ts",
    );
  });

  it("qualifies a package extracted from inside this one's src by that package", () => {
    const trailties = packageSrcDir("trailties");
    expect(declaringFile(symbolAt(`${packageSrcDir("thor")}/error.ts`), trailties)).toBe(
      "pkg:thor:error.ts",
    );
    expect(declaringFile(symbolAt(`${trailties}/generators/base.ts`), trailties)).toBe(
      "generators/base.ts",
    );
  });

  it("marks a TypeScript lib global external", () => {
    // `class Cleaner extends Error` — no package entity is `Error`, and the
    // walk must follow nothing rather than proximity-guess between same-named
    // candidates.
    expect(declaringFile(symbolAt("/repo/node_modules/typescript/lib/lib.es5.d.ts"), SRC)).toBe(
      EXTERNAL_DECL_FILE,
    );
  });

  it("marks a node_modules package external, symlinked scope directory included", () => {
    // A workspace package reached through its node_modules symlink rather than
    // its realpath does NOT match the packages-dir shape, so it classifies
    // external — resolving to nothing, never to a wrong same-named candidate.
    expect(
      declaringFile(symbolAt("/repo/node_modules/@blazetrails/activemodel/dist/model.d.ts"), SRC),
    ).toBe(EXTERNAL_DECL_FILE);
    expect(declaringFile(symbolAt("/repo/node_modules/pg/lib/index.d.ts"), SRC)).toBe(
      EXTERNAL_DECL_FILE,
    );
  });

  it("marks a sibling of the packages dir external rather than qualifying it", () => {
    // `<packagesDir>/<pkg>/(src|dist)/...` is the whole shape; a path that
    // escapes upward has no package to name.
    expect(declaringFile(symbolAt("/repo/scripts/parity/types.ts"), SRC)).toBe(EXTERNAL_DECL_FILE);
    expect(declaringFile(symbolAt("/repo/packages/activemodel/model.ts"), SRC)).toBe(
      EXTERNAL_DECL_FILE,
    );
  });

  it("returns undefined when the symbol has no declaration at all", () => {
    expect(declaringFile(undefined, SRC)).toBeUndefined();
    expect(declaringFile({} as unknown as ts.Symbol, SRC)).toBeUndefined();
  });
});

describe("bodyless declarations (RFC 0126)", () => {
  it("flags an interface's method and property signatures, not the body beside them", () => {
    const info = extractFromFiles("/p", {
      "attribute-methods.ts": `
        export interface AttributeMethodHost {
          attributeMethodPatternsCache(): Map<string, unknown>;
          attributeMethodPatterns: unknown[];
        }
        export function attributeMethodPatternsCache(
          this: AttributeMethodHost,
        ): Map<string, unknown> {
          return new Map();
        }
      `,
    });
    const iface = info.modules["attribute-methods.ts:AttributeMethodHost"];
    expect(iface.instanceMethods.map((m) => [m.name, m.bodyless === true])).toEqual([
      ["attributeMethodPatternsCache", true],
      ["attributeMethodPatterns", true],
    ]);
    const fn = info.fileFunctions!["attribute-methods.ts"].find(
      (f) => f.name === "attributeMethodPatternsCache",
    )!;
    expect(fn.bodyless).toBeUndefined();
  });

  it("flags a `declare` class property, and no other", () => {
    const info = extractFromFiles("/p", {
      "model.ts": `
        export class Model {
          declare static modelName: string;
          declare errors: string[];
          static plainStatic: string;
          plain = 1;
        }
      `,
    });
    const model = info.classes["model.ts:Model"];
    const shape = (m: MethodInfo) => [m.name, m.bodyless === true, m.declared === true];
    expect([...model.classMethods, ...model.instanceMethods].map(shape)).toEqual([
      ["modelName", true, true],
      ["plainStatic", false, false],
      ["errors", true, true],
      ["plain", false, false],
    ]);
  });

  it("adds no owner at all for an exported TYPE ALIAS member", () => {
    // The other half of the story: a type alias naming the method must not
    // change the findings for it either. It cannot — the extractor never walks
    // a TypeAliasDeclaration, so the alias contributes no member and
    // `ownersWithBodies` is never reached. Pinned here because "no code path"
    // is exactly the kind of guarantee a later walker addition would break
    // silently, re-retiring every baselined row for the aliased name.
    const info = extractFromFiles("/p", {
      "attribute-methods.ts": `
        export type AttributeMethodHost = {
          attributeMethodPatternsCache(): Map<string, unknown>;
        };
        export function attributeMethodPatternsCache(
          this: AttributeMethodHost,
        ): Map<string, unknown> {
          return new Map();
        }
      `,
    });
    const entities = { ...info.classes, ...info.modules };
    // The only entity is the synthesized mixin over the file's `this`-typed
    // exports, which carries the real body; the alias itself is not one.
    expect(Object.keys(entities)).toEqual(["attribute-methods.ts:AttributeMethods"]);
    const declarations = [
      ...Object.values(entities).flatMap((e) => e.instanceMethods),
      ...info.fileFunctions!["attribute-methods.ts"],
    ].filter((m) => m.name === "attributeMethodPatternsCache");
    expect(declarations.length).toBe(2);
    expect(declarations.every((m) => m.bodyless === undefined)).toBe(true);
  });

  it("flags an object-literal member that is a bare reference, not an inline body", () => {
    const methods = objectLiteralMethods(
      `function isAttributeMethod(name: string): boolean { return true; }
       const NS = { aliased: isAttributeMethod };
       export const ClassMethods = {
         isAttributeMethod,
         viaProperty: isAttributeMethod,
         viaNamespace: NS.aliased,
         inline(name: string): boolean { return true; },
         arrow: (name: string): boolean => true,
       };`,
    );
    expect(methods.map((m) => [m.name, m.bodyless === true])).toEqual([
      ["isAttributeMethod", true],
      ["viaProperty", true],
      ["viaNamespace", true],
      ["inline", false],
      ["arrow", false],
    ]);
  });
});

describe("extractFromProgram — defineModule section visibility", () => {
  // Rails declares mixin-member visibility with statement-position `private` /
  // `protected` inside the module body (`relation/query_methods.rb:1604`, `:1663`,
  // `:1677`; `relation/spawn_methods.rb:71`). The TS port has to export those
  // helpers as ordinary top-level functions so the section object can reference
  // them, so they extracted as public and every reader of the manifest counted a
  // Rails-private helper as public surface.
  function visibilities(source: string): Record<string, [string, boolean]> {
    const info = extractFromFiles("/p", { "query-methods.ts": source });
    const out: Record<string, [string, boolean]> = {};
    for (const f of fileFunctionsOf(info, "query-methods.ts")) {
      out[f.name] = [f.visibility, !!f.internal];
    }
    return out;
  }

  it("records an empty defineModule so an include of it resolves", () => {
    const info = extractFromFiles("/p", {
      "mod.ts": `export const Mod = defineModule({}) as { run(): void };`,
    });
    expect(info.modules["mod.ts:Mod"]).toBeDefined();
  });

  it("stamps protected and private sections onto their top-level functions", () => {
    expect(
      visibilities(`
        export function where() {}
        export function buildSubquery() {}
        export function buildArel() {}
        export const QueryMethodsPublicInstanceMethods = { where } as const;
        export const QueryMethodsProtectedInstanceMethods = { buildSubquery } as const;
        export const QueryMethodsPrivateInstanceMethods = { buildArel } as const;
        export const QueryMethods = defineModule(
          QueryMethodsPublicInstanceMethods,
          QueryMethodsProtectedInstanceMethods,
          QueryMethodsPrivateInstanceMethods,
        );
      `),
    ).toMatchObject({
      where: ["public", false],
      buildSubquery: ["protected", true],
      buildArel: ["private", true],
    });
  });

  it("stamps an ALIAS entry onto the function it references", () => {
    // `buildHavingClause: buildWhereClause` (query_methods.rb:1654).
    expect(
      visibilities(`
        export function buildWhereClause() {}
        export const QueryMethodsProtectedInstanceMethods = {
          buildWhereClause,
          buildHavingClause: buildWhereClause,
        } as const;
        export const QueryMethods = defineModule({}, QueryMethodsProtectedInstanceMethods);
      `),
    ).toMatchObject({ buildWhereClause: ["protected", true] });
  });

  it("reads an INLINE section object literal", () => {
    expect(
      visibilities(`
        export function relationWith() {}
        export const SpawnMethods = defineModule({}, undefined, { relationWith });
      `),
    ).toMatchObject({ relationWith: ["private", true] });
  });

  it("reports a section entry that resolves to no same-file top-level function", () => {
    expect(() =>
      visibilities(`
        import { elsewhere } from "./other.js";
        export const QueryMethods = defineModule({}, undefined, { elsewhere });
      `),
    ).toThrow(/defineModule private section entry does not resolve/);
  });
});

describe("extractFromProgram — a bodied object literal beside a bodyless declaration", () => {
  it("lets the object literal supersede a same-named all-bodyless module", () => {
    const info = extractFromFiles("/p", {
      "accepts-multiparameter-time.ts": `
        export interface InstanceMethods {
          serialize(value: unknown): unknown;
          cast(value: unknown): unknown;
        }
        export const InstanceMethods = {
          serialize(value: unknown) {
            return value;
          },
          cast(value: unknown) {
            return value;
          },
        };
      `,
    });
    const mod = info.modules["accepts-multiparameter-time.ts:InstanceMethods"];
    expect(mod.instanceMethods.map((m) => m.name).sort()).toEqual(["cast", "serialize"]);
    expect(mod.instanceMethods.every((m) => m.bodyless !== true)).toBe(true);
  });

  it("keeps a declared member the object literal does not define", () => {
    const info = extractFromFiles("/p", {
      "helper.ts": `
        export interface InstanceMethods {
          serialize(value: unknown): unknown;
          assertValidValue(value: unknown): void;
        }
        export const InstanceMethods = {
          serialize(value: unknown) {
            return value;
          },
        };
      `,
    });
    const mod = info.modules["helper.ts:InstanceMethods"];
    expect(mod.instanceMethods.map((m) => m.name).sort()).toEqual([
      "assertValidValue",
      "serialize",
    ]);
    expect(mod.instanceMethods.find((m) => m.name === "assertValidValue")!.bodyless).toBe(true);
  });

  it("leaves a module that has any bodied member alone", () => {
    const info = extractFromFiles("/p", {
      "ns.ts": `
        export namespace Predications {
          export function eq() {}
        }
        export const Predications = {
          gt() {},
        };
      `,
    });
    const mod = info.modules["ns.ts:Predications"];
    expect(mod.instanceMethods.map((m) => m.name)).not.toContain("gt");
  });

  it("leaves a registered class alone", () => {
    const info = extractFromFiles("/p", {
      "clazz.ts": `
        export class Type {
          cast(value: unknown) {
            return value;
          }
        }
        export const Type = { serialize() {} } as any;
      `,
    });
    expect(info.classes["clazz.ts:Type"].instanceMethods.map((m) => m.name)).toEqual(["cast"]);
    expect(info.modules["clazz.ts:Type"]).toBeUndefined();
  });
});

describe("extractFromProgram — alias bindings", () => {
  const SRC = `
    export function buildWhereClause(opts: unknown, rest: unknown[] = []): unknown {
      return [opts, rest];
    }
    export const QueryMethods = {
      buildWhereClause,
      buildHavingClause: buildWhereClause,
    };
  `;

  it("records aliasOf for a bare reference to another function the file declares", () => {
    const info = extractFromFiles("/p", { "query-methods.ts": SRC });
    const mod = info.modules["query-methods.ts:QueryMethods"];
    const alias = mod.instanceMethods.find((m) => m.name === "buildHavingClause")!;
    expect(alias.bodyless).toBe(true);
    expect(alias.aliasOf).toBe("buildWhereClause");
  });

  it("records no aliasOf for a shorthand binding of the same name", () => {
    const info = extractFromFiles("/p", { "query-methods.ts": SRC });
    const mod = info.modules["query-methods.ts:QueryMethods"];
    const own = mod.instanceMethods.find((m) => m.name === "buildWhereClause")!;
    expect(own.aliasOf).toBeUndefined();
  });
});

describe("extractFromProgram — attribute() generated readers", () => {
  const SRC = `
    export interface Image {
      width(...args: unknown[]): Promise<number>;
      humanSize(...args: unknown[]): Promise<string>;
    }
    export interface Image {
      type(...args: unknown[]): Promise<string>;
    }
    export class Image {
      static attribute(name: string, key?: string): void {}
      signature(): string { return ""; }
    }
    {
      Image.attribute("type", "format");
      Image.attribute("signature");
      Image.attribute("width");
      Image.attribute("human_size");
    }
  `;

  it("credits each literal name as a bodied member on a listed class", () => {
    const info = extractFromFiles("/p", { "image.ts": SRC });
    const klass = info.classes["image.ts:Image"];
    expect(klass.instanceMethods.find((m) => m.name === "width")!.bodyless).toBeUndefined();
    expect(klass.instanceMethods.find((m) => m.name === "humanSize")!.bodyless).toBeUndefined();
  });

  it("credits the name, not the key, of a two-argument call", () => {
    const info = extractFromFiles("/p", { "image.ts": SRC });
    const names = info.classes["image.ts:Image"].instanceMethods.map((m) => m.name);
    expect(names).toContain("type");
    expect(names).not.toContain("format");
  });

  it("keeps a bodied member the class already defines", () => {
    const info = extractFromFiles("/p", { "image.ts": SRC });
    const klass = info.classes["image.ts:Image"];
    const signatures = klass.instanceMethods.filter((m) => m.name === "signature");
    expect(signatures).toHaveLength(1);
    expect(signatures[0].params).toEqual([]);
    expect(signatures[0].line).toBe(11);
  });

  it("skips a receiver that is not a class in the file", () => {
    const info = extractFromFiles("/p", {
      "image.ts": `${SRC}\n{ Other.attribute("width"); }`,
    });
    expect(info.classes["image.ts:Other"]).toBeUndefined();
  });

  it("leaves an unlisted class's readers declaration-only", () => {
    const info = extractFromFiles("/p", { "other.ts": SRC });
    const klass = info.classes["other.ts:Image"];
    const width = klass.instanceMethods.find((m) => m.name === "width");
    expect(width === undefined || width.bodyless === true).toBe(true);
  });
});

describe("extractFromProgram — defineColumnMethods() generated column methods", () => {
  const SRC = `
    export interface ColumnMethods {
      bitVarying(...names: string[]): unknown;
      binary(...names: string[]): unknown;
      blob(...names: string[]): unknown;
    }
    export class TableDefinition {
      static defineColumnMethods(...columnTypes: string[]): void {}
    }
    export interface TableDefinition extends ColumnMethods {}
    TableDefinition.defineColumnMethods("bit_varying", "binary");
    TableDefinition.prototype.blob = TableDefinition.prototype.binary;
  `;

  it("credits each literal column type as a bodied member of the receiver", () => {
    const info = extractFromFiles("/p", { "schema-definitions.ts": SRC });
    const klass = info.classes["schema-definitions.ts:TableDefinition"];
    const bitVarying = klass.instanceMethods.find((m) => m.name === "bitVarying")!;
    expect(bitVarying.bodyless).toBeUndefined();
    expect(klass.instanceMethods.find((m) => m.name === "binary")!.bodyless).toBeUndefined();
  });

  it("credits a prototype alias assignment with aliasOf", () => {
    const info = extractFromFiles("/p", { "schema-definitions.ts": SRC });
    const klass = info.classes["schema-definitions.ts:TableDefinition"];
    const blob = klass.instanceMethods.find((m) => m.name === "blob")!;
    expect(blob.bodyless).toBeUndefined();
    expect(blob.aliasOf).toBe("binary");
  });

  it("keeps the visibility and receipts of the declare property an alias fills", () => {
    const info = extractFromFiles("/p", {
      "dsl.ts": `
        export class DSL {
          feature(name: string): void {}
          /** @noRailsEquivalent PERMANENT */
          protected declare get: DSL["feature"];
        }
        DSL.prototype.get = DSL.prototype.feature;
      `,
    });
    const get = info.classes["dsl.ts:DSL"].instanceMethods.find((m) => m.name === "get")!;
    expect(get).toMatchObject({
      aliasOf: "feature",
      visibility: "protected",
      noRailsEquivalent: "PERMANENT",
    });
    expect(get.params.map((p) => p.name)).toEqual(["name"]);
    expect(get.bodyless).toBeUndefined();
    expect(get.declared).toBeUndefined();
  });

  it("gives a prototype alias of a bodied method that method's parameters", () => {
    const info = extractFromFiles("/p", {
      "builder.ts": `
        export class HashBuilder {
          onCharacters(string: string): void {}
        }
        export interface HashBuilder { onCdataBlock(cdata: string): void }
        HashBuilder.prototype.onCdataBlock = HashBuilder.prototype.onCharacters;
      `,
    });
    const klass = info.classes["builder.ts:HashBuilder"];
    const alias = klass.instanceMethods.find((m) => m.name === "onCdataBlock")!;
    expect(alias.aliasOf).toBe("onCharacters");
    expect(alias.params.map((p) => p.name)).toEqual(["string"]);
  });

  it("credits a module's included hook to every class that includes the module", () => {
    const hooked = SRC.replace(
      /TableDefinition\.defineColumnMethods[^]*$/,
      `export const ColumnMethods = {};
       ColumnMethods[included] = function (base) {
         base.defineColumnMethods("bit_varying", "binary");
         base.prototype.blob = base.prototype.binary;
       };
       export class Table { static defineColumnMethods(...columnTypes: string[]): void {} }
       export interface Table extends ColumnMethods {}
       include(TableDefinition, ColumnMethods);
       include(Table, ColumnMethods);`,
    );
    const info = extractFromFiles("/p", { "schema-definitions.ts": hooked });
    for (const name of ["TableDefinition", "Table"]) {
      const klass = info.classes[`schema-definitions.ts:${name}`];
      expect(klass.instanceMethods.find((m) => m.name === "bitVarying")!.bodyless).toBeUndefined();
      expect(klass.instanceMethods.find((m) => m.name === "blob")!.aliasOf).toBe("binary");
    }
  });
});

describe("extractFromProgram — a module on a static property", () => {
  it("credits the included literal's methods under the dotted seat", () => {
    const info = extractFromFiles("/p", {
      "compatibility.ts": `export class V7_0 {
        static TableDefinition = { column(name: string) {} };
      }`,
    });
    const mod = info.modules["compatibility.ts:V7_0.TableDefinition"];
    expect(mod.name).toBe("TableDefinition");
    expect(mod.instanceMethods.map((m) => m.name)).toEqual(["column"]);
  });
});

describe("extractFromProgram — configAccessor() generated accessors", () => {
  it("credits the class and instance accessors on the module whose included hook calls it", () => {
    const info = extractFromFiles("/p", {
      "request-forgery-protection.ts": `
        export const RequestForgeryProtection = {
          included(base: any): void {
            base.configAccessor("perFormCsrfTokens");
          },
        };
      `,
    });
    const mod = info.modules["request-forgery-protection.ts:RequestForgeryProtection"];
    const seat = (members: MethodInfo[]) =>
      members.filter((m) => m.name === "perFormCsrfTokens").map((m) => m.writer === true);
    expect(seat(mod.classMethods)).toEqual([false, true]);
    expect(seat(mod.instanceMethods)).toEqual([false, true]);
  });
});

describe("extractFromProgram — classAttribute() generated accessors", () => {
  const TZ = `
    import { classAttribute } from "@blazetrails/activesupport";
    export interface TimeZoneConversionHost {
      timeZoneAwareTypes: string[];
      skipTimeZoneConversionForAttributes: string[];
    }
    export const TimeZoneConversion = {
      included(base: any): void {
        classAttribute.call(base, "timeZoneAwareTypes", { instanceWriter: false });
        classAttribute.call(base, "skipTimeZoneConversionForAttributes", {
          instanceAccessor: false,
        });
      },
    };
  `;

  it("credits nothing for an accessor declared on a class the instance holds", () => {
    const info = extractFromFiles("/p", {
      "model-config.ts": `
        import { classAttribute } from "@blazetrails/activesupport";
        import { rbModAttrReader } from "@blazetrails/ruby-compat/object";
        export class ModelConfig {
          private _modelClass: any;
          setup(): void {
            classAttribute.call(this._modelClass, "paperTrailOptions");
            rbModAttrReader(this._modelClass, "paperTrailEvent");
          }
        }
      `,
    });
    const klass = info.classes["model-config.ts:ModelConfig"];
    const names = [...klass.instanceMethods, ...klass.classMethods].map((m) => m.name);
    expect(names).toContain("setup");
    expect(names).not.toContain("paperTrailOptions");
    expect(names).not.toContain("paperTrailEvent");
  });

  it("credits the accessor as a bodied member of the module that calls it", () => {
    const info = extractFromFiles("/p", { "time-zone-conversion.ts": TZ });
    const mod = info.modules["time-zone-conversion.ts:TimeZoneConversion"];
    const generated = mod.classMethods.filter((m) => m.name.startsWith("timeZone"));
    expect(generated.map((m) => [m.name, m.writer === true])).toEqual([
      ["timeZoneAwareTypes", false],
      ["timeZoneAwareTypes", true],
    ]);
    expect(generated[0].bodyless).toBeUndefined();
    expect(mod.instanceMethods.map((m) => m.name)).toContain("timeZoneAwareTypes");
  });

  it("omits the instance seat when instanceAccessor is false", () => {
    const info = extractFromFiles("/p", { "time-zone-conversion.ts": TZ });
    const mod = info.modules["time-zone-conversion.ts:TimeZoneConversion"];
    expect(mod.classMethods.map((m) => m.name)).toContain("skipTimeZoneConversionForAttributes");
    expect(mod.instanceMethods.map((m) => m.name)).not.toContain(
      "skipTimeZoneConversionForAttributes",
    );
  });

  it("credits the writer on the class seat, and on the instance seat unless instanceWriter is false", () => {
    const info = extractFromFiles("/p", { "time-zone-conversion.ts": TZ });
    const mod = info.modules["time-zone-conversion.ts:TimeZoneConversion"];
    const writers = (members: MethodInfo[]) =>
      members.filter((m) => m.writer === true).map((m) => m.name);
    expect(writers(mod.classMethods)).toEqual([
      "timeZoneAwareTypes",
      "skipTimeZoneConversionForAttributes",
    ]);
    expect(writers(mod.instanceMethods)).not.toContain("timeZoneAwareTypes");
    expect(mod.classMethods.map((m) => m.name)).toContain("isTimeZoneAwareTypes");
  });

  it("resolves a class static block and an object-literal [included] module", () => {
    const info = extractFromFiles("/p", {
      "error.ts": `
        import { classAttribute } from "@blazetrails/activesupport";
        export class Error {
          static {
            classAttribute.call(this, "i18nCustomizeFullMessage", { default: false });
          }
        }
      `,
      "optimistic.ts": `
        import { classAttribute, included } from "@blazetrails/activesupport";
        export const Optimistic = {
          [included](base: any): void {
            classAttribute.call(base, "lockOptimistically", { instanceWriter: false });
          },
        };
      `,
    });
    const seats = (c: ClassInfo, name: string) =>
      [...c.classMethods, ...c.instanceMethods]
        .filter((m) => m.name === name)
        .map((m) => `${m.isStatic ? "static" : "instance"}${m.writer ? " writer" : ""}`);
    expect(seats(info.classes["error.ts:Error"], "i18nCustomizeFullMessage")).toEqual([
      "static",
      "static writer",
      "instance",
      "instance writer",
    ]);
    expect(seats(info.modules["optimistic.ts:Optimistic"], "lockOptimistically")).toEqual([
      "static",
      "static writer",
      "instance",
    ]);
  });

  it("credits a top-level Module#included block to the module const it is called on", () => {
    const info = extractFromFiles("/p", {
      "conversion.ts": `
        import { classAttribute, included } from "@blazetrails/activesupport";
        export const Conversion = {} as Record<string, unknown>;
        Conversion.included(null, function (this: object) {
          classAttribute.call(this, "paramDelimiter", { instanceReader: false, default: "-" });
        });
      `,
      "deduplicable.ts": `
        import { classAttribute, included } from "@blazetrails/activesupport";
        export const Deduplicable = {} as Record<string, unknown>;
        Deduplicable[included] = function (this: object) {
          classAttribute.call(this, "registry");
        };
      `,
      "logging.ts": `
        import { cattrAccessor, Concern, extend } from "@blazetrails/activesupport";
        export const Logging = {} as Record<string, unknown>;
        extend(Logging, Concern);
        Concern.included.call(Logging as never, null, function (this: object) {
          cattrAccessor.call(this, "logger", { default: null });
        });
      `,
    });
    expect(
      [
        ...info.modules["logging.ts:Logging"].classMethods,
        ...info.modules["logging.ts:Logging"].instanceMethods,
      ].some((m) => m.name === "logger"),
    ).toBe(true);
    const seats = (c: ClassInfo, name: string) =>
      [...c.classMethods, ...c.instanceMethods]
        .filter((m) => m.name === name)
        .map((m) => `${m.isStatic ? "static" : "instance"}${m.writer ? " writer" : ""}`);
    expect(seats(info.modules["conversion.ts:Conversion"], "paramDelimiter")).toEqual([
      "static",
      "static writer",
      "instance writer",
    ]);
    expect(seats(info.modules["deduplicable.ts:Deduplicable"], "registry")).toEqual([
      "static",
      "static writer",
      "instance",
      "instance writer",
    ]);
  });

  it("credits an included block on a chained extend(X, Concern).included", () => {
    const info = extractFromFiles("/p", {
      "rescuable.ts": `
        import { classAttribute, Concern, extend } from "@blazetrails/activesupport";
        export const Rescuable = { rescueWithHandler };
        extend(Rescuable, Concern).included(null, function (this: object) {
          classAttribute.call(this, "rescueHandlers", { default: [] });
        });
        export function rescueWithHandler() {}
      `,
    });
    const members = Object.values(info.modules)
      .filter((m) => m.name === "Rescuable")
      .flatMap((m) => [...m.classMethods, ...m.instanceMethods]);
    expect(members.some((m) => m.name === "rescueHandlers")).toBe(true);
  });

  it("credits a get/set accessor seated on a namespace object as the reader and writer", () => {
    const info = extractFromFiles("/p", {
      "namespaces.ts": `
        export const ActiveSupport = { Cache: { name: "ActiveSupport::Cache" } as { name: string; _v: number } };
      `,
      "cache.ts": `
        import { ActiveSupport } from "./namespaces.js";
        export function lookupStore() {}
        Object.defineProperty(ActiveSupport.Cache, "formatVersion", {
          get(): number {
            return ActiveSupport.Cache._v;
          },
          set(value: number) {
            ActiveSupport.Cache._v = value;
          },
        });
      `,
    });
    const seats = (info.fileFunctions?.["cache.ts"] ?? [])
      .filter((m) => m.name === "formatVersion")
      .map((m) => (m.writer ? "writer" : "reader"));
    expect(seats).toEqual(["reader", "writer"]);
  });

  it("credits mattrReader / mattrAccessor with only the halves each macro installs, and no predicate", () => {
    const info = extractFromFiles("/p", {
      "configurable.ts": `
        import { mattrAccessor, mattrReader } from "@blazetrails/activesupport";
        export class Configurable {
          static {
            mattrReader.call(this, "config", { default: 1 });
            mattrAccessor.call(this, "listeners");
          }
        }
      `,
    });
    const klass = info.classes["configurable.ts:Configurable"];
    const seats = (name: string) =>
      [...klass.classMethods, ...klass.instanceMethods]
        .filter((m) => m.name === name)
        .map((m) => `${m.isStatic ? "static" : "instance"}${m.writer ? " writer" : ""}`);
    expect(seats("config")).toEqual(["static", "instance"]);
    expect(seats("listeners")).toEqual(["static", "static writer", "instance", "instance writer"]);
    expect(seats("isConfig")).toEqual([]);
  });

  it("credits mattrAccessor on the file module when a function only returns another file's class", () => {
    const info = extractFromFiles("/p", {
      "document.ts": `export class Document { css(): void {} }`,
      "testing.ts": `
        import { mattrAccessor } from "@blazetrails/activesupport";
        import { Document } from "./document.js";
        export const Testing = {} as { defaultHtmlVersion: string };
        mattrAccessor.call(Testing, "defaultHtmlVersion", { default: ":html5" });
        export function htmlDocument(): typeof Document {
          return Document;
        }
      `,
    });
    expect(info.modules["testing.ts:htmlDocument__mixin"]).toBeUndefined();
    const mod = info.modules["testing.ts:Testing"];
    expect(mod.synthesizedFileModule).toBe(true);
    expect(mod.classMethods.some((m) => m.name === "defaultHtmlVersion")).toBe(true);
  });

  it("credits mattrAccessor on an imported module to the file that reopens it", () => {
    const info = extractFromFiles("/p", {
      "namespaces.ts": `export const Devise = {} as { loginWithin: number };`,
      "models/magic-link.ts": `
        import { mattrAccessor } from "@blazetrails/activesupport";
        import { Devise } from "../namespaces.js";
        mattrAccessor.call(Devise, "loginWithin");
      `,
    });
    const mod = info.modules["models/magic-link.ts:Devise"];
    expect(mod.classMethods.filter((m) => m.name === "loginWithin").length).toBe(2);
  });

  it("does not read a class nested in a callback as the class a function returns", () => {
    const info = extractFromFiles("/p", {
      "document.ts": `export class Document { css(): void {} }`,
      "testing.ts": `
        import { mattrAccessor } from "@blazetrails/activesupport";
        import { Document } from "./document.js";
        export const Testing = {} as { defaultHtmlVersion: string };
        mattrAccessor.call(Testing, "defaultHtmlVersion");
        export function htmlDocument(): typeof Document {
          [1].forEach(() => { class Local {} });
          return Document;
        }
      `,
    });
    expect(info.modules["testing.ts:htmlDocument__mixin"]).toBeUndefined();
    expect(info.modules["testing.ts:Testing"].synthesizedFileModule).toBe(true);
  });

  it("does not read a function that returns a local class on one branch only as a mixin", () => {
    const info = extractFromFiles("/p", {
      "document.ts": `export class Document { css(): void {} }`,
      "testing.ts": `
        import { mattrAccessor } from "@blazetrails/activesupport";
        import { Document } from "./document.js";
        export const Testing = {} as { defaultHtmlVersion: string };
        mattrAccessor.call(Testing, "defaultHtmlVersion");
        export function htmlDocument(flag: boolean): typeof Document {
          if (flag) {
            class Local extends Document {}
            return Local;
          }
          return Document;
        }
      `,
    });
    expect(info.modules["testing.ts:htmlDocument__mixin"]).toBeUndefined();
    expect(info.modules["testing.ts:Testing"].synthesizedFileModule).toBe(true);
  });

  it("counts a class's internal method and a same-line internal file function as two", () => {
    const method = (name: string, isStatic: boolean): MethodInfo => ({
      name,
      visibility: "public",
      params: [],
      isStatic,
      line: 3,
      file: "testing.ts",
      internal: true,
    });
    const klass: ClassInfo = {
      name: "Parser",
      file: "testing.ts",
      includes: [],
      extends: [],
      instanceMethods: [method("choose", false)],
      classMethods: [],
    };
    expect(countTsInternalNames("testing.ts", [klass], [], [method("choose", false)], [])).toBe(2);
  });

  it("counts a synthesized file module's own internal members once, beside its internal functions", () => {
    const fn = (name: string, line: number, internal: boolean): MethodInfo => ({
      name,
      visibility: "public",
      params: [],
      isStatic: false,
      line,
      file: "testing.ts",
      ...(internal ? { internal: true } : {}),
    });
    const fileFunctions = [fn("isHtml5Support", 6, false), fn("chooseParser", 8, true)];
    const testing: ClassInfo = {
      name: "Testing",
      file: "testing.ts",
      includes: [],
      extends: [],
      instanceMethods: fileFunctions.map((m) => ({ ...m })),
      classMethods: [{ ...fn("secret", 5, true), isStatic: true }],
      synthesizedFileModule: true,
    };
    expect(countTsInternalNames("testing.ts", [], [testing], fileFunctions, [])).toBe(2);
  });

  it("marks every member of an @internal mattrAccessor call internal, counted on the file module", () => {
    const info = extractFromFiles("/p", {
      "testing.ts": `
        import { mattrAccessor, mattrReader } from "@blazetrails/activesupport";
        export const Testing = {} as { secret: string; open: string; hidden: string };
        /** @internal */
        mattrAccessor.call(Testing, "secret");
        mattrAccessor.call(Testing, "open");
        /** @internal */
        mattrReader.call(Testing, "hidden");
        export function isHtml5Support(): boolean {
          return true;
        }
      `,
    });
    const mod = info.modules["testing.ts:Testing"];
    expect(mod.synthesizedFileModule).toBe(true);
    const internal = (ms: MethodInfo[]): string[] =>
      ms.filter((m) => m.internal === true).map((m) => `${m.name}${m.writer ? "=" : ""}`);
    expect(internal(mod.classMethods)).toEqual(["secret", "secret=", "hidden"]);
    expect(internal(mod.instanceMethods)).toEqual(["secret", "secret=", "hidden"]);
    expect(
      countTsInternalNames(
        "testing.ts",
        [],
        Object.values(info.modules),
        info.fileFunctions?.["testing.ts"],
        [],
      ),
    ).toBe(6);
  });

  it("credits top-level attrInternal and delegate on a class's prototype", () => {
    const info = extractFromFiles("/p", {
      "controller-helper.ts": `
        import { attrInternal, delegate } from "@blazetrails/activesupport";
        const DELEGATES = ["params", "session"] as const;
        export class ControllerHelper {}
        attrInternal.call(ControllerHelper.prototype, "controller");
        /** @internal */
        attrInternal.call(ControllerHelper.prototype, "secret");
        delegate.call(ControllerHelper.prototype, ...DELEGATES, { to: "controller" });
        delegate.call(ControllerHelper.prototype, "flash", { to: "controller", prefix: true });
      `,
    });
    const klass = info.classes["controller-helper.ts:ControllerHelper"];
    const seats = (name: string) =>
      [...klass.classMethods, ...klass.instanceMethods]
        .filter((m) => m.name === name)
        .map((m) => `${m.isStatic ? "static" : "instance"}${m.writer ? " writer" : ""}`);
    expect(seats("controller")).toEqual(["instance", "instance writer"]);
    expect(seats("params")).toEqual(["instance"]);
    expect(seats("session")).toEqual(["instance"]);
    expect(seats("flash")).toEqual([]);
    expect(
      klass.instanceMethods.filter((m) => m.name === "controller").map((m) => m.internal),
    ).toEqual([undefined, undefined]);
    expect(klass.instanceMethods.filter((m) => m.name === "secret").map((m) => m.internal)).toEqual(
      [true, true],
    );
  });

  it("credits a top-level delegate on a plain-object module", () => {
    const info = extractFromFiles("/p", {
      "through-association.ts": `
        import { delegate } from "@blazetrails/activesupport";
        export const ThroughAssociation = { transaction() {} };
        delegate.call(ThroughAssociation, "sourceReflection", { to: "reflection" });
      `,
    });
    const mod = info.modules["through-association.ts:ThroughAssociation"];
    expect(mod.instanceMethods.map((m) => m.name)).toContain("sourceReflection");
  });

  it("does not credit a delegate on a class or an imported receiver as a plain-object module", () => {
    const info = extractFromFiles("/p", {
      "host.ts": `
        import { delegate } from "@blazetrails/activesupport";
        import { Other as Local } from "./other.js";
        export class Klass {}
        delegate.call(Klass, "fromClass", { to: "target" });
        delegate.call(Local, "fromImport", { to: "target" });
      `,
    });
    const names = Object.values(info.modules)
      .concat(Object.values(info.classes))
      .flatMap((e) => e.instanceMethods.map((m) => m.name));
    expect(names).not.toContain("fromClass");
    expect(names).not.toContain("fromImport");
  });

  it("credits a nested module's alias seated in a class static block", () => {
    const info = extractFromFiles("/p", {
      "compatibility.ts": `
        export class V6_0 {
          static TableDefinition: Record<string, unknown> = {
            references(this: object, ...args: unknown[]) { return args; },
          };
          static {
            V6_0.TableDefinition.belongsTo = V6_0.TableDefinition.references;
          }
        }
      `,
    });
    const mod = info.modules["compatibility.ts:V6_0.TableDefinition"];
    expect(mod.instanceMethods.find((m) => m.name === "belongsTo")?.aliasOf).toBe("references");
  });

  it("seats a cattrAccessor inside an onLoad block on the hook's module", () => {
    const info = extractFromFiles("/p", {
      "form-helper.ts": `
        import { cattrAccessor, onLoad } from "@blazetrails/activesupport";
        onLoad("action_view", (base) => {
          cattrAccessor.call(base, "defaultFormBuilder", { instanceReader: false, instanceWriter: false });
        });
      `,
    });
    const mod = info.modules["form-helper.ts:ActionView"];
    expect(mod.classMethods.map((m) => `${m.name}${m.writer ? "=" : ""}`)).toEqual([
      "defaultFormBuilder",
      "defaultFormBuilder=",
    ]);
    expect(mod.instanceMethods).toEqual([]);
  });

  it("does not seat a cattrAccessor inside a lifecycle onLoad block on a module", () => {
    const info = extractFromFiles("/p", {
      "railtie.ts": `
        import { cattrAccessor, onLoad } from "@blazetrails/activesupport";
        onLoad("after_initialize", (base) => {
          cattrAccessor.call(base, "logger");
        });
      `,
    });
    expect(Object.keys(info.modules).filter((k) => k.startsWith("railtie.ts:"))).toEqual([]);
  });

  it("credits a Module's attrReader / attrWriter with the instance half each installs", () => {
    const info = extractFromFiles("/p", {
      "base.ts": `
        import { Module } from "@blazetrails/ruby-compat";
        export interface Base {
          options: unknown;
          args: unknown[];
          shell: unknown;
        }
        import { Base as ThorBase } from "./shell.js";
        ThorBase.attrReader("options", "args");
        ThorBase.attrWriter("options");
        const names = ["shell"];
        ThorBase.attrReader(...names);
        export const Base = Object.assign(ThorBase, {});
      `,
    });
    const mod = info.classes["base.ts:Base"] ?? info.modules["base.ts:Base"];
    const seats = (name: string) =>
      [...mod.classMethods, ...mod.instanceMethods]
        .filter((m) => m.name === name && m.bodyless !== true)
        .map((m) => `${m.isStatic ? "static" : "instance"}${m.writer ? " writer" : ""}`);
    expect(seats("options")).toEqual(["instance", "instance writer"]);
    expect(seats("args")).toEqual(["instance"]);
    expect(seats("shell")).toEqual([]);
  });

  it("does not seat an object literal with no [included] or [extended] hook", () => {
    const info = extractFromFiles("/p", {
      "helpers.ts": `
        import { classAttribute } from "@blazetrails/activesupport";
        const install = Symbol("install");
        export const Helpers = {
          [install](base: any): void {
            classAttribute.call(base, "lockOptimistically");
          },
        };
      `,
    });
    expect(info.modules["helpers.ts:Helpers"]).toBeUndefined();
  });

  it("credits nothing for a non-literal attribute name", () => {
    const info = extractFromFiles("/p", {
      "dynamic.ts": `
        import { classAttribute } from "@blazetrails/activesupport";
        export interface Host {
          normalizedAttributes: Set<string>;
        }
        const name = "normalizedAttributes";
        export const Normalization = {
          included(base: any): void {
            classAttribute.call(base, name);
          },
        };
      `,
    });
    const mod = info.modules["dynamic.ts:Normalization"];
    expect(mod.classMethods.map((m) => m.name)).not.toContain("normalizedAttributes");
    expect(mod.instanceMethods.map((m) => m.name)).not.toContain("normalizedAttributes");
  });

  it("credits a name the file never declares", () => {
    const info = extractFromFiles("/p", {
      "undeclared.ts": `
        import { classAttribute } from "@blazetrails/activesupport";
        export const Normalization = {
          included(base: any): void {
            classAttribute.call(base, "normalizedAttributes");
          },
        };
      `,
    });
    const mod = info.modules["undeclared.ts:Normalization"];
    expect(mod.classMethods.map((m) => m.name)).toContain("normalizedAttributes");
  });

  it("credits nothing when neither the enclosing scope nor the receiver resolves", () => {
    const info = extractFromFiles("/p", {
      "loose.ts": `
        import { classAttribute } from "@blazetrails/activesupport";
        export interface Host {
          executor: unknown;
        }
        classAttribute.call(Unknown, "executor");
      `,
    });
    for (const mod of Object.values(info.modules)) {
      expect(mod.classMethods.map((m) => m.name)).not.toContain("executor");
    }
  });

  it("credits the receiver when the call site is top level", () => {
    const info = extractFromFiles("/p", {
      "reloader.ts": `
        import { classAttribute } from "@blazetrails/activesupport";
        export class Reloader {
          static check() {}
        }
        export interface Reloader {
          executor: unknown;
        }
        classAttribute.call(Reloader, "executor");
      `,
    });
    expect(info.classes["reloader.ts:Reloader"].classMethods.map((m) => m.name)).toContain(
      "executor",
    );
  });
});

describe("creditMixinObjectLiteralKeys", () => {
  const credited = (source: string): MethodInfo[] => {
    const { sourceFile, checker } = compile(source);
    return creditMixinObjectLiteralKeys(sourceFile, checker, VIRTUAL);
  };

  // `with: withCte` (relation/query-methods.ts:1797) — Rails' `def with(*args)`
  // (query_methods.rb:493). `function with()` is unwritable: `with` is a
  // reserved word in strict mode, so the property key is the only place the
  // Rails name can appear.
  it("credits a renamed property key whose value is a local function declaration", () => {
    const methods = credited(
      `function withCte(a: number): void {}
       export const Mixin = { with: withCte } as const;`,
    );
    expect(methods.map((m) => m.name)).toEqual(["with"]);
    expect(methods[0].aliasOf).toBe("withCte");
    expect(methods[0].params.map((p) => p.name)).toEqual(["a"]);
  });

  // `excluding,` / `without,` (query_methods.rb:1574, `alias without excluding`)
  // — one shared Ruby body ported once as a factory and bound to both names.
  it("credits shorthand keys bound from a factory call", () => {
    const methods = credited(
      `function excludingWithCallee(callee: string) {
         return function (records: unknown[]): void {};
       }
       const excluding = excludingWithCallee("excluding");
       const without = excludingWithCallee("without");
       export const Mixin = { excluding, without } as const;`,
    );
    expect(methods.map((m) => m.name)).toEqual(["excluding", "without"]);
  });

  it("credits nothing for a non-function const", () => {
    const methods = credited(
      `const notAFunction = 42;
       export const Mixin = { notAFunction } as const;`,
    );
    expect(methods).toEqual([]);
  });

  it("credits nothing for an imported binding", () => {
    const methods = credited(
      `import { elsewhere } from "./elsewhere.js";
       export const Mixin = { here: elsewhere } as const;`,
    );
    expect(methods).toEqual([]);
  });

  it("credits nothing for a non-identifier value or an unexported literal", () => {
    expect(credited(`export const Mixin = { inline() {} } as const;`)).toEqual([]);
    expect(
      credited(`function body(): void {}
                const Mixin = { alias: body } as const;`),
    ).toEqual([]);
  });

  it("credits nothing off a SCREAMING_SNAKE constant table", () => {
    const methods = credited(
      `function raise(): void {}
       export const DEFAULT_BEHAVIORS = { raise } as const;`,
    );
    expect(methods).toEqual([]);
  });
});

describe("admitsBoolean", () => {
  it("records whether a getter's or value property's type can hold a boolean", () => {
    const { instanceMethods } = extractFromSource(`
      type Adapter = { id: number };
      class Foo {
        get activeConnection(): Adapter | null { return null; }
        pending: string | null = null;
        get inUse(): boolean | null { return null; }
        get loose(): unknown { return null; }
        callback: () => void = () => {};
        isActive(): Adapter | null { return null; }
      }
    `);
    expect(Object.fromEntries(instanceMethods.map((m) => [m.name, m.admitsBoolean]))).toEqual({
      activeConnection: false,
      pending: false,
      inUse: true,
      loose: true,
      callback: undefined,
      isActive: undefined,
    });
  });
});

describe("returnsVoid", () => {
  it("records a method returning void or Promise<void>", () => {
    const { instanceMethods } = extractFromSource(`
      interface Promise<T> {
        then<R>(onfulfilled: (value: T) => R): Promise<R>;
      }
      declare var Promise: { resolve(): Promise<void> };
      class Pool {}
      class Foo {
        establishConnection(): void {}
        async connect(): Promise<void> {}
        async inferred() { await Promise.resolve(); }
        pool(): Pool { return new Pool(); }
        async lease(): Promise<Pool> { return new Pool(); }
        loose(): unknown { return null; }
      }
    `);
    expect(Object.fromEntries(instanceMethods.map((m) => [m.name, m.returnsVoid]))).toEqual({
      establishConnection: true,
      connect: true,
      inferred: true,
      pool: undefined,
      lease: undefined,
      loose: undefined,
    });
  });
});

describe("extractFromProgram — nested class expressions", () => {
  it("records a named class expression on a static property under its dotted seat", () => {
    const info = extractFromFiles("/p", {
      "scanner.ts": `
        export class Scanner {
          static Scanner = class Scanner {
            peekByte(): number { return 0; }
            /** @internal */
            isEos(): boolean { return true; }
            static Inner = class Inner { deep(): void {} };
          };
          nextToken(): void {}
        }
      `,
    });
    expect(info.classes["scanner.ts:Scanner"].instanceMethods.map((m) => m.name)).toContain(
      "nextToken",
    );
    const nested = info.classes["scanner.ts:Scanner.Scanner"];
    expect(nested.instanceMethods.find((m) => m.name === "peekByte")?.internal).toBeUndefined();
    expect(nested.instanceMethods.find((m) => m.name === "isEos")?.internal).toBe(true);
    expect(
      info.classes["scanner.ts:Scanner.Scanner.Inner"].instanceMethods.map((m) => m.name),
    ).toEqual(["deep"]);
  });

  it("records `export const Name = class Name { ... }` as a class", () => {
    const info = extractFromFiles("/p", {
      "point.ts": `export const Point = class Point { x(): number { return 0; } };`,
    });
    expect(info.classes["point.ts:Point"].instanceMethods.map((m) => m.name)).toEqual(["x"]);
    expect(info.modules["point.ts:Point"]).toBeUndefined();
  });
});

describe("seatedClassExpression", () => {
  const statements = (source: string) =>
    ts
      .createSourceFile("virtual.ts", source, ts.ScriptTarget.Latest, true)
      .statements.filter(ts.isExpressionStatement);

  it("reads the seat and class of `Ns.Name = class Name { ... }`", () => {
    const [stmt] = statements("ActiveRecord.Point = class Point { x = 0; };");
    const seated = seatedClassExpression(stmt);
    expect(seated?.seat).toBe("ActiveRecord.Point");
    expect(seated?.cls.name?.text).toBe("Point");
  });

  it("ignores an anonymous class expression and a non-class assignment", () => {
    for (const stmt of statements("Ns.A = class { };\nNs.B = 1;\nfoo();")) {
      expect(seatedClassExpression(stmt)).toBeUndefined();
    }
  });
});

describe("seatDocNode", () => {
  it.each([
    "Ns.Name",
    "(Ns as { Name: unknown }).Name",
    "(Ns as any).Inner.Name",
    "(Ns as any)!.Name",
    '(Ns as any)["Inner"].Name',
    "((Ns as unknown) as any).Name",
  ])("finds the node that carries the doc block of `%s = class Name { ... }`", (seat) => {
    const source = `/** @noRailsEquivalent PERMANENT */\n${seat} = class Name {};`;
    const [stmt] = ts.createSourceFile(
      "virtual.ts",
      source,
      ts.ScriptTarget.Latest,
      true,
    ).statements;
    const node = seatDocNode(stmt as ts.ExpressionStatement);
    expect(ts.getJSDocTags(node).map((tag) => tag.tagName.text)).toEqual(["noRailsEquivalent"]);
  });
});

describe("staticClassExpressions", () => {
  it("hosts `static CONST = new (class { ... })()` on a class named after the constant", () => {
    const [cls] = ts
      .createSourceFile(
        "virtual.ts",
        "class TestRequest { static readonly ENCODER = new (class { shouldMultipart() {} })(); }",
        ts.ScriptTarget.Latest,
        true,
      )
      .statements.filter(ts.isClassDeclaration);
    const [nested, ...rest] = staticClassExpressions(cls, "TestRequest");
    expect(rest).toEqual([]);
    expect(nested.seat).toBe("TestRequest.ENCODER");
    expect(nested.name).toBe("ENCODER");
    expect(nested.cls.members.map((member) => member.name?.getText())).toEqual(["shouldMultipart"]);
  });

  it("hosts the class expression branch of a conditional static initializer", () => {
    const [cls] = ts
      .createSourceFile(
        "virtual.ts",
        "class Db { static PReadFile = cond ? File : class PReadFile { readline() {} pread() {} }; }",
        ts.ScriptTarget.Latest,
        true,
      )
      .statements.filter(ts.isClassDeclaration);
    const [nested, ...rest] = staticClassExpressions(cls, "Db");
    expect(rest).toEqual([]);
    expect(nested.seat).toBe("Db.PReadFile");
    expect(nested.conditional).toBe(true);
    expect(nested.cls.members.map((member) => member.name?.getText())).toEqual([
      "readline",
      "pread",
    ]);
  });

  it("names an anonymous static class expression after its field, as NamedEvaluation does", () => {
    const [cls] = ts
      .createSourceFile(
        "virtual.ts",
        "class V6_0 { static ReferenceDefinition = class extends Base { indexOptions() {} }; }",
        ts.ScriptTarget.Latest,
        true,
      )
      .statements.filter(ts.isClassDeclaration);
    const [nested, ...rest] = staticClassExpressions(cls, "V6_0");
    expect(rest).toEqual([]);
    expect(nested.seat).toBe("V6_0.ReferenceDefinition");
    expect(nested.name).toBe("ReferenceDefinition");
    expect(nested.cls.members.map((member) => member.name?.getText())).toEqual(["indexOptions"]);
  });
});

describe("extractClass — @inlinedFrom on a constructor", () => {
  const api = `ActiveModel::API#initialize ${RAILS}/activemodel/lib/active_model/api.rb:80-84`;
  const core = `ActiveRecord::Core#initialize ${RAILS}/activerecord/lib/active_record/core.rb:471-482`;

  it("registers the one-line form", () => {
    const [ctor] = extractFromSource(
      `class Foo {\n  /** @inlinedFrom ${api} */\n  constructor() {}\n}`,
    ).instanceMethods;
    expect(ctor.inlinedFrom?.map((t) => `${t.module}#${t.hook}`)).toEqual([
      "ActiveModel::API#initialize",
    ]);
  });

  it("registers the multi-line form, in chain order", () => {
    const [ctor] = extractFromSource(
      `class Foo {\n  /**\n   * @inlinedFrom ${core}\n   * @inlinedFrom ${api}\n   */\n  constructor() {}\n}`,
    ).instanceMethods;
    expect(ctor.inlinedFrom?.map((t) => [t.module, t.firstLine, t.lastLine])).toEqual([
      ["ActiveRecord::Core", 471, 482],
      ["ActiveModel::API", 80, 84],
    ]);
  });

  it("records nothing on an untagged constructor, and a tagged method's tags", () => {
    const got = extractFromSource(
      `class Foo {\n  constructor() {}\n  /** @inlinedFrom ${api} */\n  save() {}\n}`,
    ).instanceMethods;
    expect(got.map((m) => m.inlinedFrom?.map((t) => t.module))).toEqual([
      undefined,
      ["ActiveModel::API"],
    ]);
  });
});

describe("extractClass — the fields a tagged constructor assigns", () => {
  const TAG = "Steps#initialize ladder/v1.0.0/lib/steps.rb:2-5";
  const assigned = (members: string) =>
    extractFromSource(`class Foo { ${members} }`).instanceMethods.find(
      (m) => m.name === "constructor",
    )!.assignedIvars;

  it("lists its assignments, the initialized fields and the parameter properties", () => {
    expect(
      assigned(`
        _count = 0;
        static _shared = 1;
        declare _step: number;
        /** @inlinedFrom ${TAG} */
        constructor(readonly name: string, other: any) {
          this._step = 0;
          this._cache ??= {};
          [this._first, other.second] = [1, 2];
          if (name) this._named = true;
        }
      `),
    ).toEqual(["_cache", "_count", "_first", "_named", "_step", "name"]);
  });

  it("follows a local holding the instance, an ivar setter and an ivar symbol", () => {
    const info = extractFromFiles("/p", {
      "ivars.ts": `
        export const _routesIvar = Symbol("@_routes");
        export declare const _ladderIvar: unique symbol;
      `,
      "base.ts": `
        import { _ladderIvar, _routesIvar } from "./ivars.js";
        declare const rbObjIvarSet: any;
        export class Base {
          /** @inlinedFrom ${TAG} */
          constructor() {
            const ivars = this as Record<string, unknown>;
            ivars._step = 0;
            (this as any)[_routesIvar] = null;
            (this as any)[_ladderIvar] = null;
            rbObjIvarSet(this, "@seat", null);
            Reflect.set(this, "_attributes", {});
          }
        }
      `,
    });
    const ctor = classOf(info, "Base").instanceMethods.find((m) => m.name === "constructor")!;
    expect(ctor.assignedIvars).toEqual(["_attributes", "_routes", "_step", "ladder", "seat"]);
  });

  it("records nothing for a constructor without a tag", () => {
    expect(assigned("constructor() { this._step = 0; }")).toBeUndefined();
  });

  it("reads the instance a static new builds", () => {
    expect(
      assigned(`
        protected constructor() { super(); }
        /** @inlinedFrom ${TAG} */
        static async new() { const obj = new this(); obj._step = await 0; return obj; }
      `),
    ).toEqual(["_step"]);
  });

  it.each([
    ["rbClassNewInstance(this, 1)", ["_step"]],
    ["await super.new.call(this, 1)", ["_step"]],
    ["rbClassNewInstance(Other, 1)", []],
  ])("reads the object a static new builds with %s", (built, fields) => {
    expect(
      assigned(`
        protected constructor() { super(); }
        /** @inlinedFrom ${TAG} */
        static async new() { const obj = ${built}; obj._step = 0; return obj; }
      `),
    ).toEqual(fields);
  });

  it("leaves out what a static new writes to another object", () => {
    expect(
      assigned(`
        protected constructor() { super(); }
        /** @inlinedFrom ${TAG} */
        static async new(options: any) {
          let obj;
          obj = new Foo();
          options._step = 0;
          this._made = 1;
          obj._seat = 1;
          return obj;
        }
      `),
    ).toEqual(["_seat"]);
  });

  it("leaves out what a nested class or function writes to its own this", () => {
    expect(
      assigned(`
        /** @inlinedFrom ${TAG} */
        constructor() {
          class In { go() { this._step = 0; } }
          function f(this: any) { this._other = 1; }
          const o = { set() { this._third = 1; } };
          [1].forEach(() => { this._seat = 1; });
        }
      `),
    ).toEqual(["_seat"]);
  });
});

describe("extractClass — @inlinedFrom on a static async new", () => {
  const api = `ActiveModel::API#initialize ${RAILS}/activemodel/lib/active_model/api.rb:80-84`;

  const NEW = `ActiveRecord::Inheritance::ClassMethods#new ${RAILS}/activerecord/lib/active_record/inheritance.rb:56-78`;

  it("folds static new into a protected constructor at its new this(...) call", () => {
    const info = extractFromSource(
      `class Foo {\n  protected constructor() { this.a(); }\n  /**\n   * @inlinedFrom ${NEW}\n   * @inlinedFrom ${api}\n   */\n  static async new() { this.pre(); const obj = new this(); await obj.post(1); return obj; }\n}`,
    );
    const ctor = info.instanceMethods.find((m) => m.name === "constructor")!;
    expect(ctor.inlinedFrom?.map((t) => t.module)).toEqual([
      "ActiveRecord::Inheritance::ClassMethods",
      "ActiveModel::API",
    ]);
    expect(ctor.callSeq).toEqual(["pre", "a", "post"]);
    expect(ctor.callArgs?.map((c) => c.name)).toEqual(["pre", "a", "post"]);
    expect(ctor.calls).not.toContain("constructor");
    const staticNew = info.classMethods.find((m) => m.name === "new")!;
    expect([staticNew.inlinedFrom, staticNew.calls, staticNew.callSeq]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("folds an untagged static new into a protected constructor at its rbClassNewInstance call", () => {
    const info = extractFromSource(
      `class Foo {\n  protected constructor() { this.a(); }\n  static async new() { const obj = rbClassNewInstance(this); await obj.post(1); return obj; }\n}`,
    );
    const ctor = info.instanceMethods.find((m) => m.name === "constructor")!;
    expect(ctor.inlinedFrom).toBeUndefined();
    expect(ctor.callSeq).toEqual(["a", "post"]);
    expect(ctor.calls).not.toContain("rbClassNewInstance");
    expect(info.classMethods.find((m) => m.name === "new")!.foldedIntoConstructor).toBe(true);
  });

  it("keeps a new expression beside the rbClassNewInstance a static new builds through", () => {
    const info = extractFromSource(
      `class Foo {\n  protected constructor() {}\n  static async new() { const obj = rbClassNewInstance(this); obj.b = new Bar(); return obj; }\n}`,
    );
    const ctor = info.instanceMethods.find((m) => m.name === "constructor")!;
    expect(ctor.callArgs?.map((c) => c.name)).toEqual(["constructor"]);
    expect(ctor.calls).not.toContain("rbClassNewInstance");
  });

  it("folds an untagged static new into a protected constructor at its super.new.call(this) call", () => {
    const info = extractFromSource(
      `class Foo extends Bar {\n  protected constructor() { super(); }\n  static override async new() { const obj = await super.new.call(this, 1); await obj.post(1); return obj; }\n}`,
    );
    const ctor = info.instanceMethods.find((m) => m.name === "constructor")!;
    expect(ctor.callSeq).toEqual(["super", "post"]);
    expect(ctor.callArgs?.map((c) => c.name)).toEqual(["super", "post"]);
    expect(ctor.calls).not.toContain("call");
    expect(ctor.calls).not.toContain("new");
    expect(info.classMethods.find((m) => m.name === "new")!.foldedIntoConstructor).toBe(true);
  });

  it("folds a static new building through an instantiated (super.new<T>).call(this)", () => {
    const info = extractFromSource(
      `class Foo extends Bar {\n  protected constructor() { super(); }\n  static override async new<T>() { const obj = await (super.new<T>).call(this, 1); await obj.post(1); return obj; }\n}`,
    );
    const ctor = info.instanceMethods.find((m) => m.name === "constructor")!;
    expect(ctor.callSeq).toEqual(["super", "post"]);
    expect(info.classMethods.find((m) => m.name === "new")!.foldedIntoConstructor).toBe(true);
  });

  it("leaves an untagged static new building another class apart", () => {
    const info = extractFromSource(
      `class Foo {\n  protected constructor() { this.a(); }\n  static async new() { return rbClassNewInstance(Bar); }\n}`,
    );
    expect(info.instanceMethods.find((m) => m.name === "constructor")!.callSeq).toEqual(["a"]);
  });

  it("leaves a public constructor and its static new apart", () => {
    const info = extractFromSource(
      `class Foo {\n  constructor() {}\n  /** @inlinedFrom ${api} */\n  static async new() { return new this(); }\n}`,
    );
    expect(info.instanceMethods.find((m) => m.name === "constructor")!.inlinedFrom).toBeUndefined();
    expect(info.classMethods.find((m) => m.name === "new")!.inlinedFrom).toHaveLength(1);
  });
});

describe("a top-level rbModDefineMethod seat", () => {
  it("is recorded as a method of the file, with params and call set", () => {
    const info = extractFromFiles("/p", {
      "core-ext.ts": `
        rbModDefineMethod(rbCNilClass, "toMsgpackWithPacker", function (this: null, packer: Packer) {
          packer.writeNil();
          return packer;
        });
      `,
    });
    const [seat] = fileFunctionsOf(info, "core-ext.ts");
    expect(seat.name).toBe("toMsgpackWithPacker");
    expect(seat.params.map((p) => p.name)).toEqual(["this", "packer"]);
    expect(seat.callSeq).toEqual(["writeNil"]);
    expect(seat.noRailsEquivalent).toBeUndefined();
  });

  it("records an alias seat with the params and call set of the method it names", () => {
    const info = extractFromFiles("/p", {
      "routes.ts": `
        rbModDefineMethod(Mapper, "deviseScope", function (this: Mapper, scope: string, blk: Block) {
          this.constraints(scope, blk);
        });
        rbModDefineMethod(Mapper, "as", Mapper.prototype.deviseScope);
        rbModDefineMethod(Mapper, "unseated", Other.prototype.deviseScope);
        rbModDefineMethod(Mapper, "missing", Mapper.prototype.absent);
      `,
    });
    const [original, alias, ...rest] = fileFunctionsOf(info, "routes.ts");
    expect(rest).toEqual([]);
    expect(alias.name).toBe("as");
    expect(alias.line).toBe(original.line! + 3);
    expect(alias.params).toEqual(original.params);
    expect(alias.callSeq).toEqual(["constraints"]);
  });

  it("carries the @noRailsEquivalent receipt written above the call", () => {
    const info = extractFromFiles("/p", {
      "object.ts": `
        /**
         * Integer#integer?
         * @noRailsEquivalent PERMANENT
         */
        rbModDefineMethod(rbCInteger, "isInteger", () => true);
      `,
    });
    const [seat] = fileFunctionsOf(info, "object.ts");
    expect(seat.noRailsEquivalent).toMatch(/^PERMANENT/);
  });

  it("records the get half of a descriptor seat as the reader", () => {
    const info = extractFromFiles("/p", {
      "warden-compat.ts": `
        rbModDefineMethod(Common, "request", {
          get(this: CommonHost) {
            return build(this.env);
          },
        });
        rbModDefineMethod(Common, "ignored", { value: 1 });
      `,
    });
    const seats = fileFunctionsOf(info, "warden-compat.ts");
    expect(seats.map((s) => s.name)).toEqual(["request"]);
    expect(seats[0].callSeq).toEqual(["env", "build"]);
  });

  it("records one seat per name a for-of literal list defines", () => {
    const info = extractFromFiles("/p", {
      "proxy.ts": `
        for (const severity of ["debug", "info"] as const) {
          rbModDefineMethod(Proxy, severity, function (message: unknown = null) {
            return this.log(severity, message);
          });
        }
      `,
    });
    const seats = fileFunctionsOf(info, "proxy.ts");
    expect(seats.map((s) => s.name)).toEqual(["debug", "info"]);
    expect(seats[0].callSeq).toEqual(["log"]);
  });
});

describe("an interface extending a same-file accessor interface", () => {
  it("records the base's get and set accessors as bodyless members", () => {
    const info = extractFromFiles("/p", {
      "lookup-context.ts": `
        interface Accessors {
          defaultVariants(): string[];
          get variants(): string[];
          set variants(value: string[]);
        }
        export interface LookupContext extends Accessors {}
        export class LookupContext {}
      `,
    });
    const members = info.modules["lookup-context.ts:LookupContext"].instanceMethods.filter(
      (m) => m.name === "variants",
    );
    expect(members.map((m) => [m.bodyless, m.writer === true])).toEqual([
      [true, false],
      [true, true],
    ]);
  });
});

describe("extractClass — a delete expression", () => {
  it("credits `delete` to the call set", () => {
    const cls = extractFromSource(
      `class Foo {
        drop(h: Record<string, number>): void {
          delete h.k;
        }
      }`,
    );
    expect(cls.instanceMethods.find((m) => m.name === "drop")!.calls).toContain("delete");
  });
});

describe("@perf and the privates lane (RFC 0218)", () => {
  const info = (): PackageInfo =>
    extractFromFiles("/p", {
      "foo.ts": `
        /** @perf 2x — PERMANENT */
        function _fastPath(): void {}
        /** @noRailsEquivalent PERMANENT */
        function helper(): void {}
        const helperAlias = helper;
        /** @internal @noRailsEquivalent PERMANENT */
        export function receipted(): void {}
        /** @internal */
        export function tagged(): void {}
        export class Foo {
          /** @perf 30% — PERMANENT */
          private hidden(): void {}
          _cache(): void {}
        }
      `,
    });

  it("records @perf on members and file-local helpers, and a helper's receipt", () => {
    const pkg = info();
    const fns = Object.fromEntries(fileFunctionsOf(pkg, "foo.ts").map((f) => [f.name, f]));
    expect(fns._fastPath.perf).toBe(true);
    expect(fns.helper.perf).toBeUndefined();
    expect(fns.helper.noRailsEquivalent).toBe("PERMANENT");
    expect(classOf(pkg, "Foo").instanceMethods.find((m) => m.name === "hidden")?.perf).toBe(true);
  });

  it("pins Intrnl = population - (_-prefixed rows) + (aliasOf rows)", () => {
    const pkg = info();
    const classes = Object.values(pkg.classes);
    const modules = Object.values(pkg.modules);
    const fns = pkg.fileFunctions?.["foo.ts"];
    const intrnl = countTsInternalNames("foo.ts", classes, modules, fns, []);
    const population = collectPrivatesPopulation("foo.ts", classes, modules, fns);
    const underscored = population.filter((p) => p.name.startsWith("_")).length;
    const aliasRows = (fns ?? []).filter((f) => f.aliasOf !== undefined).length;
    expect(population.map((p) => p.name).sort()).toEqual([
      "_cache",
      "_fastPath",
      "helper",
      "hidden",
      "tagged",
    ]);
    expect([underscored, aliasRows]).toEqual([2, 1]);
    expect(intrnl).toBe(population.length - underscored + aliasRows);
  });
});

describe("object-literal modules and Struct.new constants", () => {
  it("credits an exported literal cast to the interface that types it", () => {
    // mail/mail.ts: `export const Mail: MailConstants = { … } as unknown as MailConstants`
    const info = extractFromFiles("/p", {
      "mail.ts": `
        export interface MailConstants { defaults(): unknown; randomTag(): string }
        export const Mail: MailConstants = {
          defaults() { return null; },
          randomTag(): string { return ""; },
        } as unknown as MailConstants;
      `,
    });
    const mod = info.modules["mail.ts:Mail"];
    expect(mod.objectLiteral).toBe(true);
    expect(mod.instanceMethods.map((m) => [m.name, m.bodyless])).toEqual([
      ["defaults", undefined],
      ["randomTag", undefined],
    ]);
  });

  it("leaves a cast namespace literal with no bodies alone", () => {
    // activerecord/lib/namespaces.ts: `export const ActiveRecord = { name, loadPath } as AutoloadModule & …`
    const info = extractFromFiles("/p", {
      "namespaces.ts": `
        const loadPath = { a: 1 };
        export const ActiveRecord = { name: "ActiveRecord", loadPath } as { name: string };
      `,
    });
    expect(info.modules["namespaces.ts:ActiveRecord"]).toBeUndefined();
  });

  it("leaves an `as const` section literal alone", () => {
    // activerecord/lib/relation/calculations.ts: CalculationsPublicInstanceMethods
    const info = extractFromFiles("/p", {
      "calculations.ts": `export const Section = { pick(): void {} } as const;`,
    });
    expect(info.modules["calculations.ts:Section"]).toBeUndefined();
  });

  it("credits the literal of extend({ ... }, Mod) and its data properties", () => {
    // mail/parsers/content-type-parser.ts over content_type_parser.rb:9-10
    const info = extractFromFiles("/p", {
      "content-type-parser.ts": `
        declare function extend<T>(obj: T, ...mods: object[]): T;
        const ParserTools = {};
        export const ContentTypeParser = extend(
          {
            _transKeys: [0, 1],
            start: 1,
            ContentTypeStruct: [0],
            parse(data: string): unknown { return data; },
          },
          ParserTools,
        );
      `,
    });
    const mod = info.modules["content-type-parser.ts:ContentTypeParser"];
    expect(mod.instanceMethods).toEqual([]);
    expect(mod.classMethods.map((m) => [m.name, m.isStatic])).toEqual([
      ["_transKeys", true],
      ["start", true],
      ["parse", true],
    ]);
  });

  it("does not credit a plain literal's data properties", () => {
    // ruby-compat/lib/repl-adapter.ts: `HelperMethod = { helperMethods: {}, register() {} }`
    const info = extractFromFiles("/p", {
      "repl-adapter.ts": `export const HelperMethod = { helperMethods: {}, register(): void {} };`,
    });
    expect(info.modules["repl-adapter.ts:HelperMethod"].instanceMethods.map((m) => m.name)).toEqual(
      ["register"],
    );
  });

  it("does not make a literal of data alone a module", () => {
    const info = extractFromFiles("/p", {
      "state.ts": `export const State = { loaders: [] as string[], count: 0 };`,
    });
    expect(info.modules["state.ts:State"]).toBeUndefined();
  });

  it("does not credit a string-valued data property as an accessor slot", () => {
    // sqlite3/lib/better-sqlite3.ts: `name: "better-sqlite3"` is a driver tag, not state
    const info = extractFromFiles("/p", {
      "driver.ts": `
        declare function extend<T>(obj: T, ...mods: object[]): T;
        export const Driver = extend({ name: "x", open(): void {} }, {});
      `,
    });
    expect(info.modules["driver.ts:Driver"].classMethods.map((m) => m.name)).toEqual(["open"]);
  });

  it("credits an exported alias of a same-file literal", () => {
    // rake/file-utils-ext.ts: `export const FileUtilsExt = fileUtilsExt as …`
    const info = extractFromFiles("/p", {
      "file-utils-ext.ts": `
        interface Commands { rm(): void }
        const fileUtilsExt = {
          verboseFlag: false,
          rakeOutputMessage(message: string): void {},
        };
        export const FileUtilsExt = fileUtilsExt as typeof fileUtilsExt & Commands;
      `,
    });
    const mod = info.modules["file-utils-ext.ts:FileUtilsExt"];
    expect(mod.instanceMethods.map((m) => m.name)).toEqual(["verboseFlag", "rakeOutputMessage"]);
  });

  it("credits a Struct.new constant's members and initialize", () => {
    // mail/parsers/content_type_parser.rb:13
    const info = extractFromFiles("/p", {
      "content-type-parser.ts": `
        declare const Struct: { new: (...names: string[]) => unknown };
        const ContentTypeStruct = Struct.new("mainType", "subType");
        export const X = { parse(): unknown { return ContentTypeStruct; } };
      `,
    });
    const cls = info.classes["content-type-parser.ts:ContentTypeStruct"];
    expect(cls.instanceMethods.map((m) => [m.name, m.params.map((p) => p.kind)])).toEqual([
      ["mainType", []],
      ["subType", []],
      ["constructor", ["optional", "optional"]],
    ]);
  });
});

describe("extractClass — a static async new built by rbClassNewInstance", () => {
  const source = `declare function rbClassNewInstance<T>(klass: { prototype: T }, ...args: unknown[]): T;
    class Foo {
      protected constructor(path: string) {
        this.setPath(path);
      }
      setPath(path: string): void {}
      combineOptions(block: unknown): Promise<void> { return Promise.resolve(); }
      static async new(path: string, block?: unknown): Promise<Foo> {
        const obj = rbClassNewInstance(this, path);
        if (block != null) await obj.combineOptions(block);
        return obj;
      }
    }`;

  it("folds the static new into the constructor in place of the rbClassNewInstance call", () => {
    const cls = extractFromSource(source);
    const ctor = cls.instanceMethods.find((m) => m.name === "constructor")!;
    expect(ctor.calls).toContain("combineOptions");
    expect(ctor.calls).toContain("setPath");
    expect(ctor.calls).not.toContain("rbClassNewInstance");
    expect(ctor.callSeq).toEqual(["setPath", "combineOptions"]);
    expect(ctor.callArgs?.map((c) => c.name)).toEqual(["setPath", "combineOptions"]);
    expect(ctor.skeleton).toEqual(["ref:setPath", "if", "ref:combineOptions"]);
    expect(ctor.inlinedFrom).toBeUndefined();
  });
});

describe("native spelling receiver type", () => {
  function sitesWithLib(source: string): Record<string, CallSite[]> {
    const file = "/p/merge.ts";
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
    return Object.fromEntries(
      fileFunctionsOf(info, "merge.ts").map((fn) => [fn.name, fn.callArgs ?? []]),
    );
  }

  function argsWithLib(source: string): Record<string, string[]> {
    return Object.fromEntries(
      Object.entries(sitesWithLib(source)).map(([name, sites]) => [
        name,
        sites.filter((site) => site.name === "use").map((site) => site.args[0]),
      ]),
    );
  }

  it("marks a native spelling ~other unless the receiver is an Array or a plain object", () => {
    const args = argsWithLib(
      [
        "class Hash { [k: string]: unknown }",
        "interface Plain { a?: number }",
        "interface Extended extends Plain { b?: string }",
        "interface Fetching { fetch(k: string): unknown }",
        "interface H extends Map<string, number> {}",
        "type F = { fetch(k: string): unknown };",
        "declare function use(x: unknown): void;",
        "export function a(h: Hash, m: Map<string, number>, x: H, f: Fetching, g: F, r: Readonly<Map<string, number>>, pd: Partial<Date>) {",
        "  use(Object.assign(h, {})); use(Object.assign(m, {})); use(Object.assign(x, {})); use(Object.assign(f, {}));",
        "  use(Object.assign(g, {})); use(Object.assign(r, {})); use(Object.assign(pd, {}));",
        "}",
        "export function b(o: Record<string, unknown>, p: Plain, x: Extended) {",
        "  use(Object.assign({}, o)); use(Object.assign(p, {})); use(Object.assign(x, {}));",
        "}",
        "export function c(xs: number[][], t: [number], bytes: Uint8Array, d: Date) {",
        "  use(xs.flat()); use(t.slice()); use(xs.filter((x) => x)); use(bytes.slice()); use(bytes.filter((x) => x)); use(d);",
        "}",
        "export function e<T extends number[]>(xs: T, u: unknown) { use(xs.slice()); use(u as number[]); }",
      ].join("\n"),
    );
    expect(args.a).toEqual(Array(7).fill("call:assign~other"));
    expect(args.b).toEqual(["call:assign", "call:assign", "call:assign"]);
    expect(args.c).toEqual([
      "call:flat",
      "call:slice",
      "call:filter",
      "call:slice~other",
      "call:filter~other",
      "id:d",
    ]);
    expect(args.e).toEqual(["call:slice", "id:u"]);
  });

  it("keeps ~other off a call's receiver", () => {
    const sites = sitesWithLib(
      [
        "declare function use(x: unknown): void;",
        "export function f(bytes: Uint8Array) { bytes.filter((x) => x).forEach(use); }",
      ].join("\n"),
    );
    expect(sites.f.find((site) => site.name === "forEach")?.recv).toBe("call:filter");
  });
});

describe("guarded class reopen (connection_pool/fork.rb)", () => {
  const files = {
    "pool.ts": `export class Pool { static afterFork: () => null; }`,
    "fork.ts": `
      import { Pool } from "./pool.js";
      declare const supported: boolean;
      if (supported) {
        Pool.afterFork = function () { return null; };
      } else {
        Pool.afterFork = function () { return null; };
      }
    `,
  };

  it("credits a static assigned under the guard to the reopening file's class", () => {
    const info = extractFromFiles("/p", files);
    expect(info.classes["fork.ts:Pool"].classMethods.map((m) => m.name)).toEqual(["afterFork"]);
  });

  it("does not credit an unguarded static assignment", () => {
    const info = extractFromFiles("/p", {
      "pool.ts": files["pool.ts"],
      "fork.ts": `
        import { Pool } from "./pool.js";
        Pool.afterFork = function () { return null; };
      `,
    });
    expect(info.classes["fork.ts:Pool"]).toBeUndefined();
  });
});
