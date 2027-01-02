import { describe, expect, test } from "vitest";
import * as ts from "typescript/ast";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { Base } from "@blazetrails/activerecord";
import { CLASS_METHODS } from "../../lib/type-virtualization/synthesize.js";
import { parseSchemaTs } from "../../lib/tsc-wrapper/schema-ts-parser.js";
import {
  virtualize as virtualizeModels,
  remapLine,
  missingTables,
  type ModelTable,
  type VirtualizeOptions,
  type VirtualizeResult,
} from "../../lib/type-virtualization/virtualize.js";
import {
  inheritedDeclarations,
  declaringClasses,
} from "../../lib/type-virtualization/inherited-declarations.js";
import * as aasm from "../../../aasm/lib/model-macros.js";
import * as actionText from "../../../actiontext/lib/model-macros.js";
import * as activeStorage from "../../../activestorage/lib/model-macros.js";
import * as stateMachines from "../../../state-machines/lib/model-macros.js";
import * as stateMachineScopes from "../../../state-machines-activerecord/lib/model-macros.js";
import { modelMacros } from "../../lib/type-virtualization/model-macros.js";
import { AR_BASE } from "../../lib/type-virtualization/resolve-target.js";
import { tsApi } from "../../lib/type-virtualization/ts-api.js";

const MACROS = modelMacros([aasm, actionText, activeStorage, stateMachines, stateMachineScopes]);

function virtualize(
  text: string,
  fileName: string,
  { baseNames = ["Base"], ...options }: Partial<VirtualizeOptions> & { baseNames?: string[] } = {},
): VirtualizeResult {
  return virtualizeModels(text, fileName, {
    isModelClass: (cls) =>
      (cls.heritageClauses ?? []).some(
        (clause) =>
          clause.token === ts.SyntaxKind.ExtendsKeyword &&
          clause.types.some(
            (t) =>
              ts.isExpressionWithTypeArguments(t) && baseNames.includes(t.expression.getText()),
          ),
      ),
    modelMacros: MACROS,
    ...options,
  });
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(HERE, "fixtures");

function fixtureDirs(): string[] {
  return fs
    .readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

describe("virtualize — fixture pairs", () => {
  for (const name of fixtureDirs()) {
    const dir = path.join(FIXTURES_DIR, name);
    const inputPath = path.join(dir, "input.ts");
    const expectedPath = path.join(dir, "expected.ts");
    test(name, () => {
      const input = fs.readFileSync(inputPath, "utf8");
      const expected = fs.readFileSync(expectedPath, "utf8");
      const { text } = virtualize(input, inputPath);
      expect(text).toBe(expected);
    });
  }
});

describe("virtualize — state machines", () => {
  const shapes = (text: string): string[] =>
    [...text.matchAll(/(?:Omit<| extends )__TrailsStateMachineMethods<\{ (.*?) \}>/g)].map(
      (m) => m[1],
    );
  const model = (body: string, before = ""): string =>
    `${before}export class Vehicle extends Base {\n  static {\n    ${body}\n  }\n}\n`;
  const machine = (args: string): string => `extend(this, MacroMethods).stateMachine(${args});`;
  const shapesOf = (args: string): string[] =>
    shapes(virtualize(model(machine(args)), "vehicle.ts").text);

  test.each([
    [
      "matchers and lists",
      `(m) => { m.state(m.any.except("a"), () => {}); m.state(["b"], "c"); m.event("e"); }`,
      `state: "a" | "b" | "c"; event: "e"`,
    ],
    [
      "excluded states",
      `(m) => { m.event("e", (e) => e.transition({ exceptFrom: "a", to: "b" })); }`,
      `state: "a" | "b"; event: "e"`,
    ],
    [
      "machine transitions",
      `(m) => { m.transition({ a: "b", on: ["e", "f"] }); m.transition({ on: "off" }, { on: "g" }); }`,
      `state: "a" | "b" | "on" | "off"; event: "e" | "f" | "g"`,
    ],
    [
      "a Map with several keys that are not literals",
      `(m) => { m.event("e", (e) => e.transition(new Map([[any, "b"], [same, "c"]]))); }`,
      `state: "b" | "c"; event: "e"`,
    ],
    [
      "options with a computed key",
      `{ [KEY]: VALUE, initial: "z" }, (m) => { m.event("e"); }`,
      `state: "z"; event: "e"`,
    ],
    [
      "conditions that name no state",
      `(m) => { m.event("e", (e) => e.transition({ a: "b", if: "x", ifState: { other: "y" }, after: "z" })); m.beforeTransition({ c: "d", on: "q", do: "w" }); }`,
      `state: "a" | "b" | "c" | "d"; event: "e"`,
    ],
    [
      "names that are not literals",
      `{ initial: INITIAL }, (m) => { m.state(OTHER, "a"); m.event(NAME, "e", (e) => e.transition({ [KEY]: "b", a: TO })); }`,
      `state: "a" | "b"; event: "e"`,
    ],
  ])("reads %s", (_name, args, shape) => {
    expect(shapesOf(args)).toEqual([`action: "save"; ${shape}`]);
  });

  test("reads the action and skips a machine whose name, attribute or block is not a literal", () => {
    const block = `(m) => { m.event("e"); }`;
    expect(shapesOf(`{ action: null }, ${block}`)).toEqual([`state: never; event: "e"`]);
    expect(shapesOf(`{ integration: false }, ${block}`)).toEqual([`state: never; event: "e"`]);
    expect(shapesOf(`{ action }, ${block}`)).toEqual([`state: never; event: "e"`]);
    expect(shapesOf(`{ action: "persist" }, ${block}`)).toEqual([
      `action: "persist"; state: never; event: "e"`,
    ]);
    for (const args of [
      `NAME, ${block}`,
      `{ attribute: NAME }, ${block}`,
      `{ namespace }, ${block}`,
      `{ ...options }, ${block}`,
      `{ initial: "a" }, block`,
      `(m) => { m.event(NAME); }`,
    ]) {
      expect(shapesOf(args)).toEqual([]);
    }
  });

  test("merges a machine that one class opens twice", () => {
    const src = model(
      machine(`"status", (m) => { m.event("e"); }`) + machine(`(m) => { m.event("f"); }`),
    );
    expect(shapes(virtualize(src, "vehicle.ts").text)).toEqual([
      `name: "status"; action: "save"; state: never; event: "e" | "f"`,
    ]);
  });

  const inheritedFrom = (text: string, fileName = "vehicle.ts"): Partial<VirtualizeOptions> => {
    using retained = tsApi().createSourceFile(fileName, text);
    const classes = declaringClasses(retained.sourceFile);
    const superKeys = new Map([
      ["car.ts#Car", `${fileName}#Vehicle`],
      [`${fileName}#Vehicle`, "base.ts#Base"],
    ]);
    return {
      inheritedDeclarations: inheritedDeclarations(
        superKeys,
        () => classes,
        undefined,
        undefined,
        MACROS,
      ),
    };
  };
  test.each([
    ["an interface", model("", "export interface Vehicle extends Foo {}\n")],
    ["a registered macro", model(`this.hasRichText("body");`)],
    ["a machine", model(machine(`(m) => { m.event("e"); }`))],
  ])("a subclass keeps its own scope over a static method of a model with %s", (_name, parent) => {
    const text = parent.replace("  static {", "  static active() { return 1; }\n  static {");
    const child = car(`this.scope("active", (rel) => rel);`);
    expect(statics(carText(child, inheritedFrom(text)))).toContain("active");
    const together = virtualize(text + child, "vehicle.ts", {
      baseNames: ["Base", "Vehicle"],
    }).text;
    expect(statics(together.slice(together.indexOf("class Car")))).toContain("active");
  });
  const car = (body: string, before = ""): string =>
    `${before}export class Car extends Vehicle {\n  static {\n    ${body}\n  }\n}\n`;
  const carText = (text: string, parent: Partial<VirtualizeOptions>): string =>
    virtualize(text, "car.ts", { baseNames: ["Vehicle"], ...parent }).text;
  const reopen = `this.stateMachine((m) => { m.event("f"); });`;
  const parentLine = (shape: string): string =>
    `export interface Vehicle extends Omit<StateMachineMethods<{ ${shape} }>, "x"> {}\n`;

  test.each([
    [
      "its call",
      model(machine(`"status", { namespace: "n", attribute: "at", action: null }, (m) => {}`)),
      `name: "status"; attribute: "at"; namespace: "n"; `,
    ],
    [
      "a block that is not a literal",
      model(machine(`"status", { namespace: "n" }, block`)),
      `name: "status"; namespace: "n"; action: "save"; `,
    ],
    [
      "a skipped model",
      `/** @trails-typegen skip */\n${model(machine(`"status", (m) => {}`))}`,
      `name: "status"; action: "save"; `,
    ],
    [
      "what a hand-written line leaves to the call",
      model(
        machine(`"status", { attribute: "at", namespace: NS }, block`),
        parentLine(`name: "status"`),
      ),
      `name: "status"; attribute: "at"; action: "save"; `,
    ],
    [
      "a hand-written line for a name that a method returns",
      model(machine(`NAMES.at(0), block`), parentLine(`name: "status"`)),
      `name: "status"; action: "save"; `,
    ],
    [
      "a hand-written line for a call that is not all literals",
      model(machine(`NAME, { ...options }, block`), parentLine(`name: "status"; namespace: "n"`)),
      `name: "status"; namespace: "n"; `,
    ],
  ])(
    "a nameless reopen of another file's machine reads the parent from %s",
    (_name, text, shape) => {
      expect(shapes(carText(car(reopen), inheritedFrom(text)))).toEqual([
        `${shape}state: never; event: "f"`,
      ]);
    },
  );

  test("a parent in a declaration file is read from its generated line", () => {
    const text =
      `import type { StateMachineMethods as __M } from "@blazetrails/state-machines";\n` +
      `export declare class Vehicle extends Base {}\n` +
      `export interface Vehicle extends Omit<__M<{ name: "status"; action: "save"; state: "a"; event: "e" }>, "x"> {}\n`;
    expect(shapes(carText(car(reopen), inheritedFrom(text, "vehicle.d.ts")))).toEqual([
      `name: "status"; action: "save"; state: never; event: "f"`,
    ]);
  });

  test("a reopen gets no line when the parent's machine cannot be read or its own line covers it", () => {
    const unread = inheritedFrom(model(machine(`NAME, (m) => { m.event("e"); }`)));
    expect(shapes(carText(car(reopen), unread))).toEqual([]);
    const line = `export interface Car extends StateMachineMethods<{ name: "status"; state: "a"; event: "e" }> {}\n`;
    const read = inheritedFrom(model(machine(`"status", (m) => {}`)));
    expect(shapes(carText(car(reopen, line), read))).toEqual([]);
  });

  const statics = (text: string): string[] =>
    [...text.matchAll(/declare static (\w+)/g)].map((m) => m[1]);
  test.each([
    ["", ["withStatus", "withStatuses", "withoutStatus", "withoutStatuses"]],
    [`plural: "all_of",`, ["withStatus", "withAllOf", "withoutStatus", "withoutAllOf"]],
    [`plural: "status",`, ["withStatus", "withoutStatus"]],
    ["plural: PLURAL,", ["withStatus", "withoutStatus"]],
    ["plural: false,", ["withStatus", "withStatuses", "withoutStatus", "withoutStatuses"]],
    [
      `integration: "active-record",`,
      ["withStatus", "withStatuses", "withoutStatus", "withoutStatuses"],
    ],
    [`integration: "active-model",`, []],
    ["integration: null,", []],
    ["integration: false,", []],
  ])("a machine with { %s } gets its class methods", (options, scopes) => {
    const args = `"status", { ${options} }, (m) => { m.event("e"); }`;
    const { text } = virtualize(model(machine(args)), "vehicle.ts");
    expect(statics(text)).toEqual(["humanStatusName", "humanStatusEventName", ...scopes]);
  });

  test("a machine whose options are spread keeps its class methods", () => {
    const { text } = virtualize(model(machine(`{ ...options }, (m) => { m.event("e"); }`)), "v.ts");
    expect(statics(text)).toEqual([
      "humanStateName",
      "humanStateEventName",
      "withState",
      "withoutState",
    ]);
  });

  test("a subclass gets no scope that its superclass writes", () => {
    const src =
      model(`this.scope("withState", (names: string[]) => null);`) +
      car(machine(`(m) => { m.event("e"); }`));
    const { text } = virtualize(src, "vehicle.ts", { baseNames: ["Base", "Vehicle"] });
    expect(statics(text.slice(text.indexOf("class Car")))).toEqual([
      "humanStateName",
      "humanStateEventName",
      "withStates",
      "withoutState",
      "withoutStates",
    ]);
  });

  test("a class method or scope the model declares is not declared again", () => {
    const src = model(
      `this.scope("withState", (names: string[]) => null); ` + machine(`(m) => { m.event("e"); }`),
    ).replace("  static {", "  static humanStateName() {}\n  static {");
    const { text } = virtualize(src, "vehicle.ts");
    expect(statics(text)).toEqual([
      "withState",
      "humanStateEventName",
      "withStates",
      "withoutState",
      "withoutStates",
    ]);
  });

  test.each([
    ["a scope", `this.scope("ordered", function (by: string) { return this; });`, "ordered"],
    ["an enum scope", `this.enum("status", ["active"]);`, "notActive"],
    ["an attachment's scope", `this.hasOneAttached("avatar");`, "withAttachedAvatar"],
    ["a machine's scope", machine(`"status", (m) => { m.event("e"); }`), "withStatus"],
  ])("%s stays on relations beside a hand-declared static", (_, body, name) => {
    const text = (member: string): string =>
      virtualize(model(body).replace("  static {", `  ${member}\n  static {`), "vehicle.ts").text;
    const declared = text(`declare static ${name}: () => Relation<Vehicle>;`);
    const count = (source: string): number =>
      source.split(`${name}<__Relation extends { _take?: Vehicle | { _retypes(): Vehicle } | null;`)
        .length - 1;
    expect(statics(declared).filter((n) => n === name)).toEqual([name]);
    expect(count(declared)).toBe(1);
    expect(count(text(`static ${name}() {}`))).toBe(0);
    const scopes = `declare module "@blazetrails/activerecord" {\n  interface RelationScopes<T extends Base> { ${name}: ScopeOn<T, Vehicle>; }\n}\n`;
    expect(count(virtualize(model(body) + scopes, "vehicle.ts").text)).toBe(0);
  });

  test("an app's RelationScopes entry replaces only the scope it would repeat", () => {
    const scoped = model(`this.scope("ordered", function () { return this; });`);
    const two = (body = ""): string =>
      scoped.replace("Vehicle", "Post") +
      scoped.replace("Vehicle", "User").replace("  static {", `  ${body}\n  static {`);
    const generated = (source: string): string[] =>
      [
        ...virtualize(source, "vehicle.ts").text.matchAll(/ordered<__Relation .*?_take\?: (\w+)/g),
      ].map((m) => m[1]);
    const augment = (entry: string): string =>
      `declare module "@blazetrails/activerecord" {\n  interface RelationScopes<T extends Base> { ${entry} }\n}\n`;
    const method = (name: string): string =>
      augment(`ordered<R extends { _take?: ${name} | null }>(this: R): R;`);
    const declared = "declare static ordered: () => Relation<User>;";
    expect(generated(two() + method("Post"))).toEqual(["Post", "User"]);
    expect(generated(two(declared) + method("Post"))).toEqual(["Post", "User"]);
    expect(generated(two(declared) + method("User"))).toEqual(["Post"]);
    expect(generated(two() + augment("ordered: ScopeOn<T, Post>;"))).toEqual([]);
    expect(generated(two() + "interface RelationScopes { ordered: string }\n")).toEqual([
      "Post",
      "User",
    ]);
  });

  test("a reopen of a machine known only by its line adds no scope", () => {
    const { text } = virtualize(car(reopen), "car.ts", {
      baseNames: ["Vehicle"],
      ...inheritedFrom(model("", parentLine(`name: "status"; state: "a"; event: "e"`))),
    });
    expect(statics(text)).toEqual(["stateMachine", "humanStatusName", "humanStatusEventName"]);
  });

  test("a hand-written line does not rename a nameless machine that is not inherited", () => {
    const line = (name: string): string =>
      `export interface ${name} extends StateMachineMethods<{ name: "status"; state: "a"; event: "e" }> {}\n`;
    const nameless = machine(`(m) => { m.event("e"); }`);
    const skipped = machine(`"status", { namespace: NS }, (m) => { m.event("f"); }`);
    const expected = `action: "save"; state: never; event: "e"`;
    for (const superName of ["Base", "ApplicationRecord"]) {
      const own = model(nameless + skipped, line("Vehicle")).replace("Base", superName);
      const { text } = virtualize(own, "vehicle.ts", { baseNames: [superName] });
      expect(shapes(text)[0]).toBe(expected);
    }

    const src = model(nameless, line("Car")) + "export class Car extends Vehicle {}\n";
    const { text } = virtualize(src, "vehicle.ts", { baseNames: ["Base", "Vehicle"] });
    expect(shapes(text)[0]).toBe(expected);
  });

  test("omits every other member the model gets", () => {
    const src = model(
      `this.belongsTo("review"); this.attribute("note", "string"); ` +
        machine(`(m) => { m.event("review"); }`),
    );
    const { text } = virtualize(src, "vehicle.ts", {
      schemaColumnsByTable: { vehicles: { color: "string" } },
    });
    const header = /^export interface Vehicle extends .*$/m.exec(text)![0];
    for (const name of ["review", "note", "noteWas", "color"])
      expect(header).toContain(`"${name}"`);
  });

  test("declares stateMachine once for a class that calls it twice", () => {
    const src = model(
      `this.stateMachine((m) => { m.event("e"); }); this.stateMachine((m) => { m.event("f"); });`,
    );
    const { text } = virtualize(src, "vehicle.ts");
    expect(text.match(/declare static stateMachine:/g)).toHaveLength(1);
  });

  test("a nameless call with an unread option reopens the first machine", () => {
    const src = model(
      machine(`"status", (m) => { m.event("e"); }`) +
        machine(`{ ...OPTS }, (m) => { m.event("f"); }`),
      parentLine(`state: "a"; event: "e"`),
    );
    expect(shapes(virtualize(src, "vehicle.ts").text)).toEqual([
      `name: "status"; action: "save"; state: never; event: "e" | "f"`,
    ]);
  });

  test("a subclass that reopens a machine gets only its own names", () => {
    const src =
      model(machine(`"status", { namespace: "n" }, (m) => { m.event("e"); }`)) +
      "export class Car extends Vehicle {\n  static {\n" +
      `    this.stateMachine((m) => { m.event("f"); });\n  }\n}\n`;
    const { text } = virtualize(src, "vehicle.ts", { baseNames: ["Base", "Vehicle"] });
    expect(shapes(text)[1]).toBe(
      `name: "status"; namespace: "n"; action: "save"; state: never; event: "f"`,
    );
    expect(text).toContain("keyof InstanceType<typeof Vehicle>");
  });

  test.each([
    ["the line", "", `StateMachineMethods<{ state: "a"; event: "e" }>`, false],
    [
      "a renamed import",
      `import type { StateMachineMethods as M } from "@blazetrails/state-machines";\n`,
      `M<{ state: "a"; event: "e" }>`,
      false,
    ],
    ["a qualified name", "", `SM.StateMachineMethods<{ state: "a"; event: "e" }>`, false],
    [
      "a type alias",
      `type Machine = StateMachineMethods<{ state: "a"; event: "e" }>;\n`,
      "Machine",
      false,
    ],
    ["a named shape", "", "StateMachineMethods<Shape>", false],
    [
      "a line for another machine",
      "",
      `StateMachineMethods<{ name: "status"; state: "a"; event: "e" }>`,
      true,
    ],
  ])("a model with %s gets no duplicate", (_name, before, heritage, generated) => {
    const src = model(
      machine(`(m) => { m.event("e"); }`) +
        (generated ? machine(`"status", (m) => { m.event("e"); }`) : ""),
      `${before}export interface Vehicle extends ${heritage} {}\n`,
    );
    const { text } = virtualize(src, "vehicle.ts");
    expect(shapes(text)).toHaveLength(generated ? 1 : 0);
    expect(text.includes("as __TrailsStateMachineMethods")).toBe(generated);
  });

  test("an integer column holds the state's name unless every state gives an integer value", () => {
    const schemaColumnsByTable = { vehicles: { state: "integer" } };
    const read = (state: string): string =>
      virtualize(model(machine(`(m) => { m.state("a"${state}); }`)), "vehicle.ts", {
        schemaColumnsByTable,
      }).text;
    expect(read("")).toContain("get state(): string | null;");
    expect(read(", { value: 1 }")).toContain("get state(): number;");
    expect(read(`, { value: 1 }); m.state("b"`)).toContain("get state(): string | null;");
    expect(read(", { value: 1 }")).toMatch(/^export interface .*\| "state"/m);
  });
});

describe("virtualize — a retyped attribute", () => {
  const record =
    'class Record extends Base {\n  static { this.abstractClass = true; this.attribute("nick", "string"); }\n}\n';
  const run = (own: string, before = "", after = ""): string =>
    virtualize(
      `import { include } from "@blazetrails/activesupport";\n${before}${record}export class Post extends Record {\n  static { ${own} }\n}\n${after}`,
      "post.ts",
      { baseNames: ["Base", "Record"] },
    ).text;

  test("the first interface of the class carries the @ts-ignore", () => {
    const own = 'this.attribute("nick", "integer");';
    const ignored = /\/\*\* @ts-ignore \*\/\nexport interface Post/;
    const first = (text: string): string => text.slice(0, text.indexOf("class Record"));
    expect(run(own)).toMatch(ignored);
    expect(first(run(own, "", "include(Post, Trackable);\n"))).toMatch(ignored);
    expect(first(run(own, "export interface Post {}\n"))).toMatch(ignored);
  });

  test("a member of a union is not narrowed from an array of the union", () => {
    const { text } = virtualize(
      'export class User extends Base {}\nexport class Admin extends User {\n  static { this.attribute("nums", "integer"); }\n}\n',
      "user.ts",
      {
        baseNames: ["Base", "User"],
        schemaColumnsByTable: {
          users: { nums: { type: "array", null: false, arrayElementType: "bigint" } },
        },
      },
    );
    expect(text).toContain("get nums(): (number | bigint)[];");
    expect(text).toMatch(/@ts-ignore \*\/\nexport interface Admin/);
  });

  test.each([
    ["a declared member of the same type", "declare nick: string;", true, false],
    ["a declared member of another type", "declare nick: number;", true, true],
    ["a getter", "get nick(): number { return 1; }", false, false],
  ])("the attribute of a subclass whose superclass writes %s", (_, member, typed, ignored) => {
    const src = `class Record extends Base {\n  ${member}\n}\nexport class Post extends Record {\n  static { this.attribute("nick", "string"); }\n}\n`;
    const { text } = virtualize(src, "post.ts", { baseNames: ["Base", "Record"] });
    expect(text.includes("get nick(): string;")).toBe(typed);
    expect(text).toContain("nickWas(): string;");
    expect(text.includes("@ts-ignore")).toBe(ignored);
  });

  test("a narrowed attribute carries none", () => {
    expect(run('this.enum("nick", { a: 0 });')).not.toContain("@ts-ignore");
  });
});

describe("virtualize — deltas", () => {
  test("records one delta per injected block", () => {
    const src =
      "export class Post extends Base {\n" +
      "  static {\n" +
      '    this.attribute("title", "string");\n' +
      '    this.attribute("body", "string");\n' +
      "  }\n" +
      "}\n";
    const { deltas } = virtualize(src, "post.ts");
    expect(deltas).toHaveLength(1);
    expect(deltas[0].lineCount).toBe(39);
  });

  test("no deltas when no class matches Base", () => {
    const { deltas, text } = virtualize("export class NotAModel {}\n", "nope.ts");
    expect(deltas).toHaveLength(0);
    expect(text).toBe("export class NotAModel {}\n");
  });

  test("tableNamePrefixes prefixes the table of a model under an isolated namespace", () => {
    const src = "export class ProductLine extends Base {}\n";
    const schemaColumnsByTable = {
      bukkits_product_lines: { title: "string" },
      my_engine_product_lines: { title: "string" },
      a_b_product_lines: { title: "string" },
    };
    const tableNamePrefixes = {
      "app/models/bukkits/product-line.ts": "bukkits_",
      "app/models/my-engine/product-line.ts": "my_engine_",
      "app/models/a/b/product-line.ts": "a_b_",
    };
    for (const file of [
      "app/models/bukkits/product-line.ts",
      "app/models/my-engine/product-line.ts",
      "app/models/a/b/product-line.ts",
    ]) {
      const { text } = virtualize(src, file, { schemaColumnsByTable, tableNamePrefixes });
      expect(text).toMatch(/get title\(\): string;/);
    }
    const { text } = virtualize(src, "app/models/product-line.ts", {
      schemaColumnsByTable,
      tableNamePrefixes,
    });
    expect(text).not.toMatch(/get title/);
  });

  test("tableNamePrefixes prefixes only the default table name of a base class", () => {
    const models: ModelTable[] = [];
    const src =
      "export class ProductLine extends Base {}\n" +
      "export class Special extends ProductLine {}\n" +
      'export class Own extends Base { static override tableName = "mine"; }\n';
    virtualize(src, "app/models/bukkits/product-line.ts", {
      isModelClass: () => true,
      tableNamePrefixes: { "app/models/bukkits/product-line.ts": "bukkits_" },
      onModel: (m) => models.push({ ...m, superName: m.superName ?? "Root" }),
    });
    models.push({ ...models[0], className: "Base", superName: undefined, abstract: true });
    expect(missingTables(models, {}).map((m) => m.tableName)).toEqual([
      "bukkits_product_lines",
      "bukkits_product_lines",
      "mine",
    ]);
  });

  test("schemaColumnsByTable injects declares for columns without attribute()", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static override tableName = "posts";\n' +
      "  static {\n" +
      '    this.attribute("title", "string");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: { title: "string", body: "text", published_at: "datetime", views: "integer" },
      },
    });
    expect(text).toMatch(/get title\(\): string;/);
    expect(text.match(/get title\(\): string;/g)?.length).toBe(1);
    expect(text).toMatch(/get body\(\): string;/);
    expect(text).toMatch(/get published_at\(\):.*TimeWithZone.*date"\)\.Time/);
    expect(text).toMatch(/get views\(\): number;/);
  });

  test("belongsTo over a NOT NULL foreign key reads as non-null", () => {
    const src =
      "export class Book extends Base {\n" +
      "  static {\n" +
      '    this.belongsTo("author");\n' +
      '    this.belongsTo("genre");\n' +
      '    this.belongsTo("editor", { foreignKey: "edited_by_id" });\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "book.ts", {
      schemaColumnsByTable: {
        books: {
          author_id: { type: "integer", null: false },
          genre_id: "integer",
          edited_by_id: { type: "integer", null: false },
        },
      },
    });
    expect(text).toMatch(
      /get author\(\): Author \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<Author, [^;]*>;/,
    );
    expect(text).toMatch(/set author\(value: Author \| null\);/);
    expect(text).toMatch(
      /get genre\(\): Genre \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<Genre \| null, [^;]*>;/,
    );
    expect(text).toMatch(
      /get editor\(\): Editor \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<Editor, [^;]*>;/,
    );
  });

  test("a superclass's belongsTo is typed by the subclass's table", () => {
    const schemaColumnsByTable = {
      books: {
        author_id: { type: "integer", null: false },
        genre_id: { type: "integer", null: true },
        owner_id: { type: "integer", null: false },
        editor_id: { type: "integer", null: false },
        printer_id: { type: "integer", null: false },
      },
      admin_notes: { author_id: { type: "integer", null: false } },
    };
    const src =
      "export abstract class ApplicationRecord extends Base {\n" +
      "  static {\n" +
      '    this.belongsTo("author");\n' +
      '    this.belongsTo("genre");\n' +
      '    this.belongsTo("owner", { polymorphic: true });\n' +
      '    this.belongsTo("editor");\n' +
      '    this.belongsTo("printer");\n' +
      "  }\n" +
      "}\n" +
      "export class Middle extends ApplicationRecord { declare printer: Printer; }\n" +
      "export class Book extends Middle { declare editor: Editor; }\n" +
      "export class Novel extends Book {\n" +
      '  static { this.belongsTo("author", { className: "Novelist" }); }\n' +
      "}\n" +
      'export class Note extends Middle { static { this.tableName = "admin_notes"; } }\n';
    const { text } = virtualize(src, "book.ts", {
      isModelClass: () => true,
      globalSuperNameOf: new Map([["Novelist", "Author"]]),
      schemaColumnsByTable,
    });
    const body = (name: string): string =>
      text.slice(text.indexOf(`class ${name} `)).split(/\nexport (?:abstract )?class /)[0];
    const author = /get author\(\): NonNullable<Exclude<InstanceType<typeof Middle>\["author"\], /;
    expect(body("ApplicationRecord")).toMatch(/get author\(\): Author \| null \| /);
    expect(body("Book")).toMatch(author);
    expect(body("Book")).toContain("typed Preloaded<Book, 'author'>");
    expect(body("Book")).not.toMatch(/get (genre|owner|editor|printer)\(\)/);
    expect(body("Middle")).not.toMatch(/get author\(\)/);
    expect(body("Note")).toMatch(author);
    expect(body("Novel")).toMatch(/get author\(\): Novelist \| import/);
  });

  test.each([
    ["a has_one", 'this.hasOne("author");', "Author | null"],
    [
      "a nullable foreign key",
      'this.belongsTo("author", { foreignKey: "ghost_id" });',
      "Author | null",
    ],
    ["another class", 'this.belongsTo("author", { className: "Novelist" });', "Novelist"],
    ["an unread foreign key", 'this.belongsTo("author", { foreignKey: KEY });', "Author"],
  ])("a superclass's required belongsTo redefined as %s", (_, body, read) => {
    const src =
      'class Zine extends Base { static { this.belongsTo("author"); } }\n' +
      `class SubZine extends Zine { static { ${body} } }\n`;
    const { text } = virtualize(src, "zine.ts", {
      isModelClass: () => true,
      globalSuperNameOf: new Map([["Novelist", "Author"]]),
      schemaColumnsByTable: {
        zines: {
          author_id: { type: "integer", null: false },
          ghost_id: { type: "integer", null: true },
        },
      },
    });
    const sub = text.slice(text.indexOf("class SubZine"));
    expect(sub).toContain(`get author(): ${read} | import("@blazetrails/activerecord").Assoc`);
  });

  test("a superclass's belongsTo is typed by a prefixed table", () => {
    const file = "/app/models/lib/book.ts";
    const src =
      "abstract class ApplicationRecord extends Base {\n" +
      '  static { this.abstractClass = true; this.belongsTo("author"); }\n}\n' +
      "class Book extends ApplicationRecord {}\n" +
      'class Novel extends Book { static { this.belongsTo("author", { className: "Novelist" }); } }\n';
    const render = (tableNamePrefixes?: Record<string, string>): string =>
      virtualize(src, file, {
        isModelClass: () => true,
        globalSuperNameOf: new Map([["Novelist", "Author"]]),
        tableNamePrefixes,
        schemaColumnsByTable: { lib_books: { author_id: { type: "integer", null: false } } },
      }).text;
    const prefixed = render({ [file]: "lib_" });
    expect(prefixed).toMatch(/get author\(\): NonNullable<Exclude<InstanceType<typeof Application/);
    expect(prefixed).toMatch(/get author\(\): Novelist \| import/);
    expect(render()).not.toMatch(/get author\(\): (NonNullable|Novelist \| import)/);
  });

  test("a member the subclass generates is declared once beside a superclass's belongsTo", () => {
    const src =
      'class ApplicationRecord extends Base { static { this.belongsTo("author"); } }\n' +
      'class Book extends ApplicationRecord { static { this.storeAccessor("settings", ["author"]); } }\n';
    const { text } = virtualize(src, "book.ts", {
      isModelClass: () => true,
      schemaColumnsByTable: { books: { author_id: { type: "integer", null: false } } },
    });
    const book = text.slice(text.indexOf("class Book"));
    expect(book.match(/get author\(\): .*;/g)).toEqual(["get author(): unknown;"]);
  });

  test("belongsTo keeps a nullable reader where the foreign key cannot be read as NOT NULL", () => {
    const src =
      "export class Book extends Base {\n" +
      "  static {\n" +
      '    this.belongsTo("owner", { polymorphic: true });\n' +
      '    this.hasOne("cover");\n' +
      '    this.belongsTo("series", { foreignKey: ["series_id", "volume"] });\n' +
      "  }\n" +
      "}\n" +
      "export class Cover extends Base {\n" +
      "  static {\n" +
      '    this.belongsTo("publisher");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "book.ts", {
      schemaColumnsByTable: {
        books: {
          owner_id: { type: "integer", null: false },
          cover_id: { type: "integer", null: false },
          series_id: { type: "integer", null: false },
        },
      },
    });
    expect(text).toMatch(
      /get owner\(\): [^;]*Base \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<[^;]*Base \| null, [^;]*>;/,
    );
    expect(text).toMatch(
      /get cover\(\): Cover \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<Cover \| null, [^;]*>;/,
    );
    expect(text).toMatch(
      /get series\(\): Series \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<Series \| null, [^;]*>;/,
    );
    expect(text).toMatch(
      /get publisher\(\): Publisher \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<Publisher \| null, [^;]*>;/,
    );
  });

  test("timeZoneAwareAttributes types a datetime column as the one type it holds", () => {
    const src = "export class Post extends Base {}\n";
    const columns = { posts: { created_at: { type: "datetime", null: false } } };
    const aware = virtualize(src, "post.ts", {
      schemaColumnsByTable: columns,
      timeZoneAwareAttributes: true,
    });
    expect(aware.text).toMatch(
      /get created_at\(\): import\("@blazetrails\/activesupport"\)\.TimeWithZone;/,
    );
    const naive = virtualize(src, "post.ts", {
      schemaColumnsByTable: columns,
      timeZoneAwareAttributes: false,
    });
    expect(naive.text).toMatch(/get created_at\(\): import\("@blazetrails\/date"\)\.Time;/);
  });

  test("skipTimeZoneConversionForAttributes types a skipped column as naive Time", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static skipTimeZoneConversionForAttributes = ["published_at"];\n' +
      "}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: {
          created_at: { type: "datetime", null: false },
          published_at: { type: "datetime", null: false },
        },
      },
      timeZoneAwareAttributes: true,
    });
    expect(text).toMatch(
      /get created_at\(\): import\("@blazetrails\/activesupport"\)\.TimeWithZone;/,
    );
    expect(text).toMatch(/get published_at\(\): import\("@blazetrails\/date"\)\.Time;/);
  });

  test("skipTimeZoneConversionForAttributes is inherited from an abstract parent", () => {
    const src =
      "export class ApplicationRecord extends Base {\n" +
      "  static abstractClass = true;\n" +
      '  static skipTimeZoneConversionForAttributes = ["published_at"];\n' +
      "}\n" +
      "export class Post extends ApplicationRecord {}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: {
          created_at: { type: "datetime", null: false },
          published_at: { type: "datetime", null: false },
        },
      },
      timeZoneAwareAttributes: true,
      baseNames: ["Base", "ApplicationRecord"],
    });
    expect(text).toMatch(
      /get created_at\(\): import\("@blazetrails\/activesupport"\)\.TimeWithZone;/,
    );
    expect(text).toMatch(/get published_at\(\): import\("@blazetrails\/date"\)\.Time;/);
  });

  const TWZ = 'import("@blazetrails/activesupport").TimeWithZone';
  const TIME = 'import("@blazetrails/date").Time';
  const datetimes = {
    schemaColumnsByTable: {
      posts: {
        created_at: { type: "datetime", null: false },
        published_at: { type: "datetime", null: false },
        updated_at: { type: "datetime", null: false },
      },
    },
    timeZoneAwareAttributes: true,
    baseNames: ["Base", "ApplicationRecord", "Content"],
  };
  const columnTypes = (text: string): (string | undefined)[] =>
    Object.keys(datetimes.schemaColumnsByTable.posts).map(
      (col) => new RegExp(`get ${col}\\(\\): (.*);`).exec(text)?.[1],
    );

  test.each([
    ["a field spread", 'static x = [...ApplicationRecord.x, "updated_at"];'],
    ["a static block spread", 'static { this.x = [...this.x, "updated_at"]; }'],
    ["a super spread", 'static { this.x = [...super.x, "updated_at"]; }'],
    ["a concat", 'static x = ApplicationRecord.x.concat("updated_at");'],
    ["a cast", 'static x = [...ApplicationRecord.x, "updated_at"] as string[];'],
    [
      "successive assignments",
      'static x = [...super.x];\n  static { this.x = [...this.x, "updated_at"]; }',
    ],
  ])("skipTimeZoneConversionForAttributes resolves %s against the ancestors", (_, member) => {
    const src =
      'export class ApplicationRecord extends Base {\n  static abstractClass = true;\n  static x = ["published_at"];\n}\n' +
      `export class Post extends ApplicationRecord {\n  ${member}\n}\n`;
    const { text } = virtualize(
      src.replace(/\bx\b/g, "skipTimeZoneConversionForAttributes"),
      "post.ts",
      datetimes,
    );
    expect(columnTypes(text)).toEqual([TWZ, TIME, TIME]);
  });

  test("skipTimeZoneConversionForAttributes spreads a named grandparent past its parent", () => {
    const src =
      'export class ApplicationRecord extends Base {\n  static x = [...Base.x, "published_at"];\n}\n' +
      'export class Content extends ApplicationRecord {\n  static abstractClass = true;\n  static x = ["created_at"];\n}\n' +
      'export class Post extends Content {\n  static x = [...ApplicationRecord.x, "updated_at"];\n}\n';
    const { text } = virtualize(
      src.replace(/\bx\b/g, "skipTimeZoneConversionForAttributes"),
      "post.ts",
      datetimes,
    );
    expect(columnTypes(text)).toEqual([TWZ, TIME, TIME]);
  });

  test.each([
    ["a quoted field", 'static "x" = ["published_at"];'],
    ["a computed string field", 'static ["x"] = ["published_at"];'],
    ["a bracket assignment", 'static { this["x"] = ["published_at"]; }'],
    ["a getter", 'static get x() { return ["published_at"]; }'],
    ["an assignment by class name", 'static { Post.x = ["published_at"]; }'],
    ["an assignment after the class", '}\nPost.x = ["published_at"];\n{'],
    [
      "a read that changes nothing",
      'static x = ["published_at"]; static { this.x.includes("a"); }',
    ],
    [
      "a type-only redeclaration",
      'declare static x: string[]; static { this.x = ["published_at"]; }',
    ],
  ])("skipTimeZoneConversionForAttributes reads %s", (_, member) => {
    const src = `export class Post extends Base {\n  ${member}\n}\n`;
    const { text } = virtualize(
      src.replace(/\bx\b/g, "skipTimeZoneConversionForAttributes"),
      "post.ts",
      datetimes,
    );
    expect(columnTypes(text)).toEqual([TWZ, TIME, TWZ]);
  });

  test.each([
    ["Base past an abstract parent", "", 'static x = [...Base.x, "published_at"];'],
    ["a parent marked skip", "/** @trails-typegen skip */\n", "static x = [...super.x];"],
  ])("skipTimeZoneConversionForAttributes reads %s", (_, marker, member) => {
    const src =
      `${marker}export class ApplicationRecord extends Base {\n  ${marker && 'static x = ["published_at"];'}\n}\n` +
      `export class Post extends ApplicationRecord {\n  ${member}\n}\n`;
    const { text } = virtualize(
      src.replace(/\bx\b/g, "skipTimeZoneConversionForAttributes"),
      "post.ts",
      datetimes,
    );
    expect(columnTypes(text)).toEqual([TWZ, TIME, TWZ]);
  });

  test.each([
    ["a const reference", "static x = SKIPPED;"],
    ["a computed element", 'static x = ["published_at", column];'],
    ["a class outside the ancestors", "static x = [...Comment.x];"],
    ["an in-place change", 'static { this.x.push("published_at"); }'],
    ["an in-place change by class name", 'static { Post.x.push("published_at"); }'],
    ["an in-place change through a cast", 'static { (this.x as string[]).push("published_at"); }'],
    ["an in-place change through a non-null", 'static { this.x!.push("published_at"); }'],
    ["a parenthesized assignment", 'static { (this.x) = ["published_at"]; }'],
    ["an element assignment", 'static { this.x[0] = "published_at"; }'],
    ["a conditional assignment", 'static { if (flag) { this.x = ["published_at"]; } }'],
    ["a logical assignment", 'static { this.x ||= ["published_at"]; }'],
    ["an assignment in a static method", 'static hide() { this.x = ["published_at"]; }'],
    ["a computed getter", "static get x() { const a = skipped(); return a; }"],
    ["a list with no value", "static x: string[];"],
    ["a conditional assignment after the class", '}\nif (flag) {\n  Post.x = ["published_at"];'],
  ])("skipTimeZoneConversionForAttributes types %s as either time", (_, member) => {
    const src = `export class Post extends Base {\n  ${member}\n}\n`;
    const { text } = virtualize(
      src.replace(/\bx\b/g, "skipTimeZoneConversionForAttributes"),
      "post.ts",
      datetimes,
    );
    expect(columnTypes(text)).toEqual(Array(3).fill(`${TWZ} | ${TIME}`));
  });

  const P = 'const L = ["published_at"];\n';
  const skipping = (before: string, member: string) => {
    const src = `${before}\nexport class Post extends Base {\n  ${member}\n}\n`;
    const list = src.replace(/\bx\b/g, "skipTimeZoneConversionForAttributes");
    return columnTypes(virtualize(list, "post.ts", datetimes).text);
  };

  test.each([
    ["a const used directly", 'const L = ["published_at"];', "static x = L;"],
    ["a const cast to const", 'const L = ["published_at"] as const;', "static x = [...L];"],
    ["a const exported", 'export const L = ["published_at"];', "static x = [...L];"],
    ["a const through concat", 'const L = ["published_at"];', "static x = super.x.concat(L);"],
    ["a const in a getter", 'const L = ["published_at"];', "static get x() { return L; }"],
    ["a const in a static block", "", 'static { const L = ["published_at"]; this.x = L; }'],
    ["a const of a const", 'const C = "published_at";\nconst L = [C];', "static x = [...L];"],
    ["a const holding one name", 'const C = "published_at";', "static x = [C];"],
    ["a const passed to concat", 'const C = "published_at";', "static x = [].concat(C);"],
    ["a const by own names", 'const C = "published_at";', "static { this.x = [C, ...this.x]; }"],
    ["a const read in a loop", `${P}for (const n of L) L.at(0);`, "static x = L;"],
    ["a const spelled twice", `${P}function f(L) { L.push("a"); }`, "static x = L;"],
    ["a const only read", `${P}if (L.length > 0) log(L[0]);`, "static x = L;"],
    ["the parent's list", "const L = Base.x;", 'static x = [...L, "published_at"];'],
    ["a list only read", "", 'static x = ["published_at"];\n}\nif (on && Post.x) log(Post.x);\n{'],
    ["a held list", "", 'static x = ["published_at"];\n}\nconst l = Post.x;\nf(l);\na.pop();\n{'],
    ["an Object.assign", "", 'static { Object.assign(this, { x: ["published_at"] }); }'],
    ["a later key", "", 'static { Object.assign(this, { ...more, x: ["published_at"] }); }'],
    ["a later Object.assign", "", '}\nObject.assign(Post, { x: ["published_at"] });\n{'],
  ])("skipTimeZoneConversionForAttributes resolves %s", (_, before, member) => {
    expect(skipping(before, member)).toEqual([TWZ, TIME, TWZ]);
  });

  test.each([
    ["a const changed in place", 'const L = ["a"];\nL.push("b");', "static x = L;"],
    ["a const changed by index", 'const L = ["a"];\nL[0] = "b";', "static x = L;"],
    ["a const passed on", 'const L = ["a"];\nextend(L);', "static x = L;"],
    ["a const behind ??", 'const L = ["a"];\nconst m = L ?? [];\nm.push("b");', "static x = L;"],
    ["a const returned", 'const L = ["a"];\nconst g = () => L;\ng().push("b");', "static x = L;"],
    ["a const passed in an object", 'const L = ["a"];\nnew Foo({ L });', "static x = L;"],
    ["consts naming each other", "const A = [...B];\nconst B = [...A];", "static x = A;"],
    ["a const of two", "const L = [];\nclass O { static x = L }\nO.x.pop();", "static x = L;"],
    ["a const changed by name", 'const L = ["a"];\nL["push"]("b");', "static x = L;"],
    ["a const changed by a pattern", 'const L = ["a"];\n[L[0]] = ["b"];', "static x = L;"],
    ["a list changed by name", "", 'static x = [];\n}\nPost.x["push"]("b");\n{'],
    ["a write that runs later", "", "}\nfunction f(k = Post) { k.x = []; }\nPost.x = [];\n{"],
    ["a const with a changed length", 'const L = ["a"];\nL.length = 0;', "static x = L;"],
    ["a const naming itself", "const L = L;", "static x = L;"],
    ["a let", 'let L = ["a"];', "static x = L;"],
    ["a let element", 'let NAME = "a";', "static x = [NAME];"],
    ["an import", 'import { L } from "./l.js";', "static x = [...L];"],
    ["an old list", "", "static x = [];\n}\nconst O = Post.x;\nPost.x = [...O];\n{"],
    ["a held list", "", 'static x = [];\n}\nconst l = Post.x;\nl.push("b");\n{'],
    ["a pattern", "", 'static x = [];\n}\nconst { x: l } = Post;\nl.push("b");\n{'],
    ["a write through a call", "function f(k) { k.x = []; }", "}\nf(Post);\n{"],
    ["a conditional Object.assign", "", "static { if (flag) Object.assign(this, { x: [] }); }"],
    ["a write through a loop", "", "}\nfor (const m of [Post]) m.x = [];\n{"],
    ["a write through a callback", "", "}\n[Post].forEach((m) => { m.x = []; });\n{"],
    ["a write by type alias", "type K = typeof Post;", "}\nfunction f(k: K) { k.x = []; }\n{"],
    ["a conditional source", "", "static { Object.assign(this, on && { x: [] }); }"],
    ["a changed source", "const a = {};\na.x = [];", "static { Object.assign(this, a); }"],
    ["a const source", 'const a = { x: ["a"] };', "static { Object.assign(this, a); }"],
    ["a later source", "", "static { Object.assign(this, { x: [] }, { ...more }); }"],
    ["a later spread", "", "static { Object.assign(this, { x: [], ...more }); }"],
    ["an Object.assign of a shorthand", "", "static { Object.assign(this, { x }); }"],
  ])("skipTimeZoneConversionForAttributes types %s as either time", (_, before, member) => {
    expect(skipping(before, member)).toEqual(Array(3).fill(`${TWZ} | ${TIME}`));
  });

  test("schemaColumnsByTable skips user-authored declares", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static override tableName = "posts";\n' +
      "  declare body: string;\n" +
      "}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: { posts: { body: "text" } },
    });
    expect(text.match(/declare body:/g)?.length).toBe(1);
    expect(text).not.toMatch(/get body\(\):/);
  });

  test("schemaColumnsByTable skips `id`", () => {
    const src = "export class Post extends Base {}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: { posts: { id: "integer", name: "string" } },
    });
    expect(text).not.toMatch(/get id\(\):/);
    expect(text).toMatch(/get name\(\): string;/);
  });

  test("schemaColumnsByTable types `id` from an integer primary key", () => {
    const src = "export class Post extends Base {}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: { posts: { id: { type: "bigint", null: false, primaryKey: 0 } } },
    });
    expect(text).toMatch(/declare id: number;/);
  });

  test("schemaColumnsByTable types `id` from a uuid primary key", () => {
    const src = "export class Token extends Base {}\n";
    const { text } = virtualize(src, "token.ts", {
      schemaColumnsByTable: { tokens: { id: { type: "uuid", null: false, primaryKey: 0 } } },
    });
    expect(text).toMatch(/declare id: string;/);
  });

  const scalar = `import("@blazetrails/activerecord").PrimaryKeyScalar`;
  test.each([
    ['createTable("tokens", { id: "ulid" }, (t) => {})', scalar],
    ['createTable("tokens", { id: { type: "enum", enumType: "kind" } }, (t) => {})', scalar],
    ['createTable("tokens", { id: "binary" }, (t) => {})', "Uint8Array"],
    ['createTable("tokens", { id: "date" }, (t) => {})', "Temporal.PlainDate"],
    ['createTable("tokens", { id: "serial" }, (t) => {})', "number"],
    ['createTable("tokens", { id: "bigserial" }, (t) => {})', "number"],
    ['createTable("tokens", { id: "bigint" }, (t) => {})', "number"],
    ['createTable("tokens", {}, (t) => {})', "number"],
    [
      'createTable("tokens", { primaryKey: ["key", "shop_id"] }, (t) => { t.column("key", "ulid"); t.integer("shop_id"); })',
      `[${scalar}, number]`,
    ],
    [
      'createTable("tokens", { primaryKey: ["shop_id", "id"] }, (t) => { t.bigint("shop_id"); t.bigserial("id"); })',
      "[number, number]",
    ],
    [
      'createTable("tokens", { primaryKey: ["shop_id", "id"] }, (t) => { t.serial("shop_id"); t.column("id", "bigserial"); })',
      "[number, number]",
    ],
  ])("types `id` from ctx.%s", (call, expected) => {
    const { text } = virtualize("export class Token extends Base {}\n", "token.ts", {
      schemaColumnsByTable: parseSchemaTs(`ctx.${call};`, "schema.ts"),
    });
    expect(text).toContain(`declare id: ${expected};`);
  });

  test("a primary key of an unmapped type reads under its own name as any column of that type", () => {
    const { text } = virtualize("export class Token extends Base {}\n", "token.ts", {
      schemaColumnsByTable: parseSchemaTs(
        'ctx.createTable("tokens", { primaryKey: "key", id: "ulid" }, (t) => { t.column("other", "ulid", { null: false }); });',
        "schema.ts",
      ),
    });
    expect(text).toContain("get key(): unknown;");
    expect(text).toContain("get other(): unknown;");
  });

  test("schemaColumnsByTable types `id` as a tuple for a composite primary key", () => {
    const src = "export class Tagging extends Base {}\n";
    const { text } = virtualize(src, "tagging.ts", {
      schemaColumnsByTable: {
        taggings: {
          taggable_type: "string",
          name: { type: "string", null: false, primaryKey: 1 },
          tag_id: { type: "integer", null: false, primaryKey: 0 },
        },
      },
    });
    expect(text).toMatch(/declare id: \[number, string\];/);
  });

  test("schemaColumnsByTable quotes non-identifier and reserved-word column names", () => {
    const src = "export class Post extends Base {}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: {
          "strange-col": "string",
          "2bad": "string",
          class: "string",
          static: "string",
          interface: "string",
          private: "string",
          safe: "string",
        },
      },
    });
    expect(text).toMatch(/get safe\(\): string;/);
    expect(text).toMatch(/get "strange-col"\(\): string;/);
    expect(text).toMatch(/get "2bad"\(\): string;/);
    expect(text).toMatch(/get "class"\(\): string;/);
    expect(text).toMatch(/get "static"\(\): string;/);
    expect(text).toMatch(/get "interface"\(\): string;/);
    expect(text).toMatch(/get "private"\(\): string;/);
    expect(text).not.toMatch(/get class\(\): string;/);
    expect(text).not.toMatch(/get static\(\): string;/);
  });

  test("schemaColumnsByTable de-dupes against user-authored quoted members", () => {
    const src = "export class Post extends Base {\n" + '  declare "strange-col": string;\n' + "}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: { "strange-col": "string", safe: "string" },
      },
    });
    expect(text.match(/declare "strange-col":/g)?.length).toBe(1);
    expect(text).not.toMatch(/get "strange-col"\(\):/);
    expect(text).toMatch(/get safe\(\): string;/);
  });

  test("isKnownTarget: unknown plain association target falls back to Base", () => {
    const src =
      "export class Thing extends Base {\n" +
      "  static {\n" +
      '    this.hasOne("otherThing");\n' +
      '    this.hasMany("gadgets");\n' +
      '    this.belongsTo("owner");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "thing.ts", {
      isKnownTarget: (name) => name === "Base" || name === "Owner",
    });
    expect(text).toMatch(
      /get otherThing\(\): import\("@blazetrails\/activerecord"\)\.Base \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<import\("@blazetrails\/activerecord"\)\.Base \| null, [^;]*>;/,
    );
    expect(text).toMatch(
      /declare gadgets: .*AssociationProxy<import\("@blazetrails\/activerecord"\)\.Base>;/,
    );
    expect(text).toMatch(
      /get owner\(\): Owner \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<Owner \| null, [^;]*>;/,
    );
    expect(text).not.toMatch(/OtherThing/);
    expect(text).not.toMatch(/Gadget/);
  });

  test("isKnownTarget is scoped to the splice-site host, not a flat file scan", () => {
    const src =
      "export class A extends Base {\n" +
      "  static {\n" +
      '    this.hasOne("widget");\n' +
      "  }\n" +
      "}\n" +
      "export class B extends Base {\n" +
      "  static {\n" +
      '    this.hasOne("widget");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "ab.ts", {
      isKnownTarget: (name, host) => name === "Base" || (name === "Widget" && host.name === "A"),
    });
    expect(text).toMatch(
      /interface A \{\s*get widget\(\): Widget \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<Widget \| null, [^;]*>;/,
    );
    expect(text).toMatch(
      /interface B \{\s*get widget\(\): import\("@blazetrails\/activerecord"\)\.Base \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<import\("@blazetrails\/activerecord"\)\.Base \| null, [^;]*>;/,
    );
  });

  test("integer FK attribute() declare widens to PrimaryKeyValue", () => {
    const src =
      "export class Membership extends Base {\n" +
      "  static {\n" +
      '    this.attribute("club_id", "integer");\n' +
      '    this.attribute("rank", "integer");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "membership.ts", { attributesNullable: true });
    expect(text).toMatch(/get club_id\(\): string \| number \| bigint \| null \| undefined;/);
    expect(text).toMatch(/set club_id\(value: string \| number \| bigint \| null \| undefined\);/);
    expect(text).toMatch(/get rank\(\): number \| null;/);
  });

  const KEY = "string | number | bigint | null | undefined";
  const qualified = `[import("@blazetrails/activerecord").PrimaryKeyValue] extends [InstanceType<typeof AR.Base>["id"]] ? ${KEY} : InstanceType<typeof AR.Base>["id"]`;
  const inherited = `[import("@blazetrails/activerecord").PrimaryKeyValue] extends [InstanceType<typeof Record>["id"]] ? ${KEY} : InstanceType<typeof Record>["id"]`;
  test.each([
    ["no schema", "class Post extends Base {}", {}, KEY],
    ["an integer id of a legacy schema", "class Post extends Base {}", { id: "integer" }, KEY],
    ["a table with no id", "class Post extends Base {}", { name: "string" }, undefined],
    [
      "an abstract class",
      "class Post extends Base { static abstractClass = true; }",
      {},
      undefined,
    ],
    ["a named key", 'class Post extends Base { static primaryKey = "code"; }', {}, undefined],
    [
      "a static getter for its key",
      'class Post extends Base { static get primaryKey() { return ["a", "b"]; } }',
      {},
      undefined,
    ],
    [
      "a composite key",
      'class Post extends Base { static { this.primaryKey = ["a", "b"]; } }',
      {},
      undefined,
    ],
    [
      "a date id",
      'class Post extends Base { static { this.attribute("id", "date"); } }',
      {},
      "Temporal.PlainDate",
    ],
    ["a superclass", "class Post extends Record {}", {}, inherited],
    [
      "a superclass's named key",
      'class Record extends Base { static { this.abstractClass = true; this.primaryKey = "code"; } }\nclass Post extends Record {}',
      {},
      undefined,
    ],
    ["a qualified superclass", "class Post extends AR.Base {}", {}, qualified],
    [
      "a composite key over a superclass's scalar one",
      'class Record extends Base {}\nclass Post extends Record { static { this.primaryKey = ["a", "b"]; } }',
      {},
      'import("@blazetrails/activerecord").PrimaryKeyValue',
    ],
    ["a hand-written id", "class Post extends Base { declare id: string; }", {}, undefined],
  ])("types the `id` of a model with %s", (_, src, posts, expected) => {
    const { text } = virtualize(`${src}\n`, "post.ts", {
      baseNames: ["Base", "Record", "AR.Base"],
      schemaColumnsByTable: Object.keys(posts).length > 0 ? { posts } : undefined,
    });
    const post = text.slice(text.indexOf("class Post"));
    expect(/^ {2}id: (.*);$/m.exec(post)?.[1]).toBe(expected);
  });

  test("isKnownTarget omitted: every target is trusted verbatim", () => {
    const src =
      "export class Thing extends Base {\n" +
      "  static {\n" +
      '    this.hasOne("otherThing");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "thing.ts");
    expect(text).toMatch(
      /get otherThing\(\): OtherThing \| null \| import\("@blazetrails\/activerecord"\)\.AssociationNotLoaded<OtherThing \| null, [^;]*>;/,
    );
  });

  test("schemaColumnsByTable doesn't collide with hasMany / belongsTo names", () => {
    const src =
      "export class Post extends Base {\n" +
      "  static {\n" +
      '    this.hasMany("comments");\n' +
      '    this.belongsTo("author");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: { comments: "string", author: "string", body: "string" },
      },
    });
    expect(text.match(/declare comments:/g)?.length).toBe(1);
    expect(text.match(/get author\(\):/g)?.length).toBe(1);
    expect(text).toMatch(/get body\(\): string;/);
  });

  test("runtime-macro declares quote reserved / non-identifier names", () => {
    const src =
      "export class Post extends Base {\n" +
      "  static {\n" +
      '    this.attribute("class", "string");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "post.ts");
    expect(text).toMatch(/get "class"\(\): string;/);
    expect(text).not.toMatch(/get class\(\): string;/);
  });

  test("schemaColumnsByTable accepts the rich shape (null: true, arrayElementType)", () => {
    const src = "export class Post extends Base {}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: {
          title: { type: "string", null: false },
          bio: { type: "string", null: true },
          tags: { type: "array", null: true, arrayElementType: "integer" },
          strict_tags: { type: "array", null: false, arrayElementType: "string" },
        },
      },
    });
    expect(text).toMatch(/get title\(\): string;/);
    expect(text).toMatch(/get bio\(\): string \| null;/);
    expect(text).toMatch(/get tags\(\): number\[\] \| null;/);
    expect(text).toMatch(/get strict_tags\(\): string\[\];/);
  });

  test("schemaColumnsByTable emits Temporal types for timestamp/timestamptz/date/time columns", () => {
    const src = "export class Event extends Base {}\n";
    const { text } = virtualize(src, "event.ts", {
      schemaColumnsByTable: {
        events: {
          created_at: { type: "timestamptz", null: false },
          updated_at: { type: "timestamp", null: false },
          starts_on: { type: "date", null: true },
          duration: { type: "time", null: false },
          scheduled_at: { type: "datetime", null: true },
        },
      },
    });
    expect(text).toMatch(/get created_at\(\):.*Temporal\.Instant;/);
    expect(text).toMatch(/get updated_at\(\):.*Temporal\.PlainDateTime;/);
    expect(text).toMatch(/get starts_on\(\):.*Temporal\.PlainDate.*\| null/);
    expect(text).toMatch(/get duration\(\):.*TimeWithZone.*date"\)\.Time;/);
    expect(text).toMatch(/get scheduled_at\(\): \(.*TimeWithZone.*date"\)\.Time\) \| null/);
  });

  test("schemaColumnsByTable emits bigint for big_integer schema columns", () => {
    const src = "export class Post extends Base {}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: {
          score: { type: "big_integer", null: false },
          score_nullable: { type: "big_integer", null: true },
        },
      },
    });
    expect(text).toMatch(/get score\(\): bigint;/);
    expect(text).toMatch(/get score_nullable\(\): bigint \| null;/);
  });

  test("schemaColumnsByTable widens integer FK columns to PrimaryKeyValue", () => {
    const src = "export class Membership extends Base {}\n";
    const { text } = virtualize(src, "membership.ts", {
      schemaColumnsByTable: {
        memberships: {
          club_id: { type: "integer", null: true },
          member_id: { type: "big_integer", null: false },
          favorite_things_id: "integer",
          rank: { type: "integer", null: true },
        },
      },
    });
    expect(text).toMatch(/get club_id\(\): string \| number \| bigint \| null \| undefined;/);
    expect(text).toMatch(/get member_id\(\): string \| number \| bigint \| null \| undefined;/);
    expect(text).toMatch(
      /get favorite_things_id\(\): string \| number \| bigint \| null \| undefined;/,
    );
    expect(text).toMatch(/get rank\(\): number \| null;/);
  });

  test("schemaColumnsByTable mixing legacy string and rich shape in same table", () => {
    const src = "export class Post extends Base {}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: {
          legacy: "string",
          modern: { type: "integer", null: false },
        },
      },
    });
    expect(text).toMatch(/get legacy\(\): string;/);
    expect(text).toMatch(/get modern\(\): number;/);
  });

  test("schemaColumnsByTable emits columns in stable (sorted) order", () => {
    const src = "export class Post extends Base {}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: {
        posts: { zulu: "string", alpha: "string", mike: "string" },
      },
    });
    const alphaIdx = text.indexOf("get alpha():");
    const mikeIdx = text.indexOf("get mike():");
    const zuluIdx = text.indexOf("get zulu():");
    expect(alphaIdx).toBeGreaterThan(-1);
    expect(mikeIdx).toBeGreaterThan(alphaIdx);
    expect(zuluIdx).toBeGreaterThan(mikeIdx);
  });

  test("schemaColumnsByTable infers table name from class name when absent", () => {
    const src = "export class BlogPost extends Base {}\n";
    const { text } = virtualize(src, "blog-post.ts", {
      schemaColumnsByTable: { blog_posts: { slug: "string" } },
    });
    expect(text).toMatch(/get slug\(\): string;/);
  });

  test("skip marker yields no deltas", () => {
    const src =
      "/** @trails-typegen skip */\n" +
      "export class Post extends Base {\n" +
      '  static { this.attribute("t", "string"); }\n' +
      "}\n";
    const { deltas } = virtualize(src, "skip.ts");
    expect(deltas).toHaveLength(0);
  });
});

describe("remapLine", () => {
  test("lines above injection are unchanged", () => {
    const deltas = [{ insertedAtLine: 5, lineCount: 3 }];
    expect(remapLine(2, deltas)).toBe(2);
    expect(remapLine(5, deltas)).toBe(5);
  });

  test("lines below injection subtract the inserted line count", () => {
    const deltas = [{ insertedAtLine: 5, lineCount: 3 }];
    expect(remapLine(10, deltas)).toBe(7);
  });

  test("lines inside the injected range return null", () => {
    const deltas = [{ insertedAtLine: 5, lineCount: 3 }];
    expect(remapLine(6, deltas)).toBeNull();
    expect(remapLine(7, deltas)).toBeNull();
    expect(remapLine(8, deltas)).toBeNull();
  });

  test("multiple deltas compose correctly", () => {
    const deltas = [
      { insertedAtLine: 5, lineCount: 2 },
      { insertedAtLine: 15, lineCount: 3 },
    ];
    expect(remapLine(10, deltas)).toBe(8);
    expect(remapLine(25, deltas)).toBe(20);
    expect(remapLine(3, deltas)).toBe(3);
  });

  test("empty delta list is identity", () => {
    expect(remapLine(42, [])).toBe(42);
  });
});

describe("virtualize — prependImports", () => {
  test("prepends import type lines at the top of the file", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static { this.attribute("title", "string"); }\n' +
      "}\n";
    const { text } = virtualize(src, "post.ts", {
      prependImports: ['import type { Author } from "./author.js";'],
    });
    expect(text.startsWith('import type { Author } from "./author.js";')).toBe(true);
  });

  test("inserts after leading directives (shebang, triple-slash, @ts-nocheck)", () => {
    const src =
      "#!/usr/bin/env node\n" +
      "// @ts-nocheck\n" +
      "/// <reference types='node' />\n" +
      "\n" +
      "export class Post extends Base {\n" +
      '  static { this.attribute("title", "string"); }\n' +
      "}\n";
    const { text } = virtualize(src, "post.ts", {
      prependImports: ['import type { Author } from "./author.js";'],
    });
    const lines = text.split("\n");
    expect(lines[0]).toBe("#!/usr/bin/env node");
    expect(lines[1]).toBe("// @ts-nocheck");
    expect(lines[2]).toBe("/// <reference types='node' />");
    expect(lines[3]).toBe("");
    expect(lines[4]).toBe('import type { Author } from "./author.js";');
  });

  test("remapLine accounts for prepended lines", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static { this.attribute("title", "string"); }\n' +
      "}\n";
    const { deltas } = virtualize(src, "post.ts", {
      prependImports: ['import type { A } from "./a.js";', 'import type { B } from "./b.js";'],
    });
    expect(remapLine(0, deltas)).toBeNull();
    expect(remapLine(1, deltas)).toBeNull();
    expect(remapLine(2, deltas)).toBe(0);
  });

  test("remapLine preserves leading-directive lines when imports are inserted after them", () => {
    const src =
      "#!/usr/bin/env node\n" +
      "// @ts-nocheck\n" +
      "\n" +
      "export class Post extends Base {\n" +
      '  static { this.attribute("title", "string"); }\n' +
      "}\n";
    const { deltas } = virtualize(src, "post.ts", {
      prependImports: ['import type { Author } from "./author.js";'],
    });
    expect(remapLine(0, deltas)).toBe(0);
    expect(remapLine(1, deltas)).toBe(1);
    expect(remapLine(2, deltas)).toBe(2);
    expect(remapLine(3, deltas)).toBeNull();
    expect(remapLine(4, deltas)).toBe(3);
  });
});

describe("virtualize — multiple classes", () => {
  test("remapLine is correct for lines after the second injected block", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static { this.attribute("title", "string"); }\n' +
      "}\n" +
      "\n" +
      "export class Comment extends Base {\n" +
      '  static { this.attribute("body", "string"); }\n' +
      "}\n";
    const { text, deltas } = virtualize(src, "file.ts");
    expect(deltas).toHaveLength(2);

    const vLines = text.split("\n");
    const commentBraceVLine = vLines.findIndex((l) => l.startsWith("export class Comment"));
    expect(commentBraceVLine).toBeGreaterThan(4);
    expect(remapLine(commentBraceVLine, deltas)).toBe(4);

    const commentBodyVLine = vLines.findIndex((l) => l.includes('this.attribute("body"'));
    expect(remapLine(commentBodyVLine, deltas)).toBe(5);

    expect(remapLine(deltas[0].insertedAtLine + 1, deltas)).toBeNull();
    expect(remapLine(deltas[1].insertedAtLine + 1, deltas)).toBeNull();
  });

  test("injects declares into model classes nested inside function bodies", () => {
    const src =
      'describe("nested", () => {\n' +
      "  function makeModels() {\n" +
      "    class Widget extends Base {\n" +
      "      static {\n" +
      '        this.attribute("title", "string");\n' +
      '        this.hasMany("gadgets", { className: "Gadget" });\n' +
      "      }\n" +
      "    }\n" +
      "    return Widget;\n" +
      "  }\n" +
      "});\n";
    const { text } = virtualize(src, "file.ts");
    expect(text).toContain("get title(): string;");
    expect(text).toContain("declare gadgets:");
  });

  test("materializes standalone Model.enum(...) nested in a function body", () => {
    const src =
      'describe("nested enum", () => {\n' +
      '  it("works", () => {\n' +
      "    class Post extends Base {\n" +
      '      static { this.attribute("status", "integer"); }\n' +
      "    }\n" +
      '    Post.enum("status", { draft: 0, published: 1 });\n' +
      "  });\n" +
      "});\n";
    const { text } = virtualize(src, "file.ts");
    expect(text).toContain("isDraft");
    expect(text).toContain("isPublished");
  });

  test("an enum label that is not an identifier surfaces under its method-friendly alias", () => {
    const src =
      "class Story extends Base {\n" +
      "  static {\n" +
      '    this.enum("status", { ready: "ready", "in-progress": "in-progress" });\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "file.ts");
    expect(text).toContain("declare isInProgress: () => boolean;");
    expect(text).toContain("declare inProgressBang:");
    expect(text).toContain("declare static inProgress:");
    expect(text).toContain("declare static notInProgress:");
    expect(text).toContain('declare "isIn-progress": () => boolean;');
    expect(text).toContain('declare static "in-progress":');
    expect(text).not.toMatch(/declare (static )?\w*[Ii]n-progress/);
  });

  test("an enum alias another label already defines is declared once", () => {
    const src =
      "class Story extends Base {\n" +
      "  static {\n" +
      '    this.enum("status", { in_progress: 0, "in-progress": 1, a$b: 2 });\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "file.ts");
    expect(text.match(/declare isInProgress:/g)?.length).toBe(1);
    expect(text).toContain("declare isA$b: () => boolean;");
    expect(text).toContain("declare isAB: () => boolean;");
  });

  test("nested defineEnum binds to the same-scope class, not a sibling-scope namesake", () => {
    const src =
      'describe("d", () => {\n' +
      '  it("a", () => {\n' +
      "    class Post extends Base {\n" +
      '      static { this.attribute("status", "integer"); }\n' +
      "    }\n" +
      '    Post.enum("status", { draft: 0 });\n' +
      "  });\n" +
      '  it("b", () => {\n' +
      "    class Post extends Base {\n" +
      '      static { this.attribute("title", "string"); }\n' +
      "    }\n" +
      "  });\n" +
      "});\n";
    const { text } = virtualize(src, "file.ts");
    expect(text.match(/isDraft/g)?.length).toBe(1);
  });

  test("isModelClass predicate overrides name-based baseNames matching", () => {
    const src =
      'describe("d", () => {\n' +
      '  it("a", () => {\n' +
      "    class Company extends Base {}\n" +
      "    class Client extends Company {\n" +
      '      static { this.attribute("rating", "integer"); }\n' +
      "    }\n" +
      "  });\n" +
      '  it("b", () => {\n' +
      "    class Company {}\n" +
      "    class Client extends Company {\n" +
      '      static { this.attribute("rating", "integer"); }\n' +
      "    }\n" +
      "  });\n" +
      "});\n";
    using retained = tsApi().createSourceFile("file.ts", src);
    const sf = retained.sourceFile;
    const baseRooted = new Set<string>();
    const visit = (node: ts.Node): void => {
      if (ts.isClassDeclaration(node) && node.name?.text === "Client" && baseRooted.size === 0) {
        baseRooted.add(`${node.pos}:${node.end}`);
      }
      node.forEachChild(visit);
    };
    visit(sf);
    const { text } = virtualize(src, "file.ts", {
      isModelClass: (cls) => baseRooted.has(`${cls.pos}:${cls.end}`),
    });
    expect(text.match(/get rating\(\): number;/g)?.length).toBe(1);
  });
});

describe("virtualize — materializing-generator gaps", () => {
  test('skips `declare id` for an explicit this.attribute("id", ...)', () => {
    const src =
      "class Reply extends Base {\n" +
      "  static {\n" +
      '    this.attribute("id", "integer");\n' +
      '    this.attribute("content", "string");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "file.ts");
    expect(text).not.toMatch(/get id\(\):/);
    expect(text).toContain("get content(): string;");
  });

  test("attributesNullable renders attribute declares as `T | null`", () => {
    const src =
      "class Reply extends Base {\n" +
      '  static { this.attribute("content", "string"); }\n' +
      "}\n";
    expect(virtualize(src, "file.ts").text).toContain("get content(): string;");
    expect(virtualize(src, "file.ts", { attributesNullable: true }).text).toContain(
      "get content(): string | null;",
    );
  });

  test.each([
    ["hasMany", "hasMany", "declare owners: .*AssociationProxy<Robot>;"],
    ["hasOne", "hasMany", "declare owners: .*AssociationProxy<Robot>;"],
    ["hasMany", "belongsTo", "get owners\\(\\): Robot \\| null"],
  ])("types the last of two associations of one name, %s then %s", (first, last, expected) => {
    const src =
      "class Post extends Base {\n" +
      "  static {\n" +
      `    this.${first}("owners", { className: "User" });\n` +
      `    this.${last}("owners", { className: "Robot" });\n` +
      "  }\n" +
      "}\n";
    const { text } = virtualize(src, "file.ts");
    expect(text).toMatch(new RegExp(expected));
    expect(text.match(/(declare owners:|get owners\()/g)).toHaveLength(1);
    expect(text).not.toMatch(/\bUser\b(?!" \})/);
  });

  const USER = `this.belongsTo("owner", { className: "User" });`;
  const DELEGATED = `this.delegatedType("owner", { types: ["Robot"] });`;
  test.each([
    ["a delegatedType after an association", USER + DELEGATED, AR_BASE],
    ["an association after a delegatedType", DELEGATED + USER, "User"],
  ])("types the last of two associations, %s", (_, body, expected) => {
    const { text } = virtualize(`class Post extends Base {\n  static { ${body} }\n}\n`, "file.ts");
    expect([...text.matchAll(/get owner\(\): (.*?) \|/g)].map((m) => m[1])).toEqual([expected]);
    for (const name of ["static ownerTypes", "ownerClass", "ownerName", "buildOwner", "robot"])
      expect(text).toContain(`declare ${name}: `);
  });

  test("classNameAliases resolves association targets registered under an alias", () => {
    const src =
      "class Virus extends Base {\n" +
      '  static { this.belongsTo("octopus", { className: "EsOctopus" }); }\n' +
      "}\n";
    const aliases = new Map([["EsOctopus", "Octopus"]]);
    const { text } = virtualize(src, "file.ts", { classNameAliases: aliases });
    expect(text).toContain(
      `get octopus(): Octopus | null | import("@blazetrails/activerecord").AssociationNotLoaded<Octopus | null, ".includes('octopus') in the controller, typed Preloaded<Virus, 'octopus'>">;`,
    );
    expect(text).not.toMatch(/declare octopus: EsOctopus/);
  });

  test("associationTargets overrides the through-association element type", () => {
    const src =
      "class Author extends Base {\n" +
      '  static { this.hasMany("commentsWithOrder", { through: "posts", source: "comments" }); }\n' +
      "}\n";
    const targets = new Map([["Author#commentsWithOrder", "Comment"]]);
    const { text } = virtualize(src, "file.ts", { associationTargets: targets });
    expect(text).toContain(
      'declare commentsWithOrder: import("@blazetrails/activerecord").AssociationProxy<Comment>;',
    );
    expect(text).not.toMatch(/CommentsWithOrder/);
  });

  test("cross-file subtype: narrowed declare is kept when superclass chain lives in another file", () => {
    const src =
      "class Comment extends Base {\n" +
      '  static { this.belongsTo("post"); }\n' +
      "}\n" +
      "class SpecialComment extends Comment {\n" +
      '  static { this.belongsTo("post", { className: "SpecialPost" }); }\n' +
      "}\n";
    const globalSuperNameOf = new Map([["SpecialPost", "Post"]]);
    const { text } = virtualize(src, "comment.ts", {
      isModelClass: () => true,
      globalSuperNameOf,
    });
    expect(text.slice(text.indexOf("class SpecialComment"))).toContain(
      `get post(): SpecialPost | null | import("@blazetrails/activerecord").AssociationNotLoaded<SpecialPost | null, ".includes('post') in the controller, typed Preloaded<SpecialComment, 'post'>">;`,
    );
  });

  test("subclass association overrides across a 3-level chain (suppress, keep subtype, effective target)", () => {
    const src =
      "class Post extends Base {}\n" +
      "class SpecialPost extends Post {}\n" +
      "class Sibling extends Base {}\n" +
      "class Root extends Base {\n" +
      '  static { this.belongsTo("post"); }\n' +
      "}\n" +
      "class Mid extends Root {\n" +
      '  static { this.belongsTo("post", { className: "Sibling" }); }\n' +
      "}\n" +
      "class Leaf extends Mid {\n" +
      '  static { this.belongsTo("post", { className: "SpecialPost" }); }\n' +
      "}\n";
    const { text } = virtualize(src, "file.ts", { isModelClass: () => true });
    const midBody = text.slice(text.indexOf("class Mid"), text.indexOf("class Leaf"));
    expect(midBody).not.toMatch(/declare post:/);
    expect(text.slice(text.indexOf("class Leaf"))).toContain(
      `get post(): SpecialPost | null | import("@blazetrails/activerecord").AssociationNotLoaded<SpecialPost | null, ".includes('post') in the controller, typed Preloaded<Leaf, 'post'>">;`,
    );
  });
});

function indexOfNthNewline(text: string, n: number): number {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const next = text.indexOf("\n", idx);
    if (next === -1) return text.length;
    idx = next + 1;
  }
  return idx;
}

describe("virtualize — include() interface bridge", () => {
  test("emits interface-merge for include() of a local class", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      'import { QueryMethods } from "./query-methods.js";\n' +
      "export class Relation {}\n" +
      "include(Relation, QueryMethods);\n";
    const { text } = virtualize(src, "relation.ts");
    expect(text).toMatch(
      /import type \{ Included as __TrailsIncluded \} from "@blazetrails\/activesupport";/,
    );
    expect(text).toMatch(/interface Relation extends __TrailsIncluded<typeof QueryMethods> \{\}/);
  });

  test("groups multiple include() calls on the same class into one heritage list", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      'import { A, B } from "./mods.js";\n' +
      "export class Relation {}\n" +
      "include(Relation, A);\n" +
      "include(Relation, B);\n";
    const { text } = virtualize(src, "relation.ts");
    const m = text.match(/interface Relation extends ([^{]+) \{\}/);
    expect(m).not.toBeNull();
    expect(m![1]).toContain("__TrailsIncluded<typeof A>");
    expect(m![1]).toContain("__TrailsIncluded<typeof B>");
    expect(text.match(/interface Relation extends/g)?.length).toBe(1);
  });

  test("ignores include() when not imported from activesupport", () => {
    const src =
      'import { include } from "./local-helper.js";\n' +
      "export class Foo {}\n" +
      "include(Foo, Bar);\n";
    const { text } = virtualize(src, "foo.ts");
    expect(text).not.toMatch(/interface Foo extends/);
  });

  test("ignores include() when target class is not declared in this file", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      'import { External } from "./external.js";\n' +
      "include(External, Mod);\n";
    const { text } = virtualize(src, "x.ts");
    expect(text).not.toMatch(/interface External/);
  });

  test("preserves export modifier and generic type params on the merged interface", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      'import { QM } from "./qm.js";\n' +
      "export class Relation<T extends Base> {}\n" +
      "include(Relation, QM);\n";
    const { text } = virtualize(src, "relation.ts");
    expect(text).toMatch(
      /export interface Relation<T extends Base> extends __TrailsIncluded<typeof QM> \{\}/,
    );
  });

  test("skips include() with non-typeof-queryable module expressions (object literals)", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      "export class Foo {}\n" +
      "include(Foo, { bar() {} });\n";
    const { text } = virtualize(src, "foo.ts");
    expect(text).not.toMatch(/interface Foo extends/);
  });

  test("accepts property-access module expressions (typeof Mod.InstanceMethods)", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      'import * as Persistence from "./persistence.js";\n' +
      "export class Foo {}\n" +
      "include(Foo, Persistence.InstanceMethods);\n";
    const { text } = virtualize(src, "foo.ts");
    expect(text).toMatch(
      /interface Foo extends __TrailsIncluded<typeof Persistence\.InstanceMethods> \{\}/,
    );
  });

  test("aliased include import (`include as inc`) is not picked up", () => {
    const src =
      'import { include as inc } from "@blazetrails/activesupport";\n' +
      "function include(c: any, m: any) {}\n" +
      "export class Foo {}\n" +
      "include(Foo, Bar);\n";
    const { text } = virtualize(src, "foo.ts");
    expect(text).not.toMatch(/interface Foo extends/);
    expect(text).not.toMatch(/__TrailsIncluded/);
  });

  test("multi-line module expression — delta math survives embedded newlines", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      'import * as Persistence from "./persistence.js";\n' +
      "export class Foo {}\n" +
      "include(\n  Foo,\n  Persistence\n    .InstanceMethods,\n);\n" +
      "const target = 42;\n";
    const { text, deltas } = virtualize(src, "foo.ts");
    expect(text).toMatch(/__TrailsIncluded<typeof Persistence[\s\S]*\.InstanceMethods>/);
    const headDelta = deltas[0];
    const headLines = text
      .slice(0, indexOfNthNewline(text, headDelta.insertedAtLine + headDelta.lineCount + 1))
      .split(/\r?\n/);
    expect(headLines[headDelta.insertedAtLine + 1]).toMatch(/import type \{ Included as/);
  });

  test("reuses existing `Included as __TrailsIncluded` import — emits interfaces but not a duplicate import", () => {
    const src =
      "import type { Included as __TrailsIncluded } from '@blazetrails/activesupport'\n" +
      'import { include } from "@blazetrails/activesupport";\n' +
      'import { QM } from "./qm.js";\n' +
      "export class Relation {}\n" +
      "include(Relation, QM);\n";
    const { text } = virtualize(src, "relation.ts");
    expect(text.match(/import type \{ Included as __TrailsIncluded \}/g)?.length).toBe(1);
    expect(text).toMatch(/interface Relation extends __TrailsIncluded<typeof QM>/);
  });

  test("bails entirely when __TrailsIncluded is bound by something else", () => {
    const src =
      'import { __TrailsIncluded } from "./local.js";\n' +
      'import { include } from "@blazetrails/activesupport";\n' +
      "export class Relation {}\n" +
      "include(Relation, QM);\n";
    const { text } = virtualize(src, "relation.ts");
    expect(text).not.toMatch(/import type \{ Included as __TrailsIncluded \}/);
    expect(text).not.toMatch(/interface Relation extends/);
  });

  test("skips auto-bridge for classes the user hand-declares an interface for", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      'import { FinderMethods } from "./finder-methods.js";\n' +
      "export class Relation<T> {}\n" +
      "export interface Relation<T> { find(...args: unknown[]): Promise<T>; }\n" +
      "include(Relation, FinderMethods);\n";
    const { text } = virtualize(src, "relation.ts");
    expect(text).not.toMatch(/interface Relation<T> extends __TrailsIncluded/);
  });

  test("bails when __TrailsIncluded is bound by an enum or namespace", () => {
    for (const decl of [
      "enum __TrailsIncluded { A }",
      "namespace __TrailsIncluded { export const x = 1; }",
    ]) {
      const src =
        decl +
        "\n" +
        'import { include } from "@blazetrails/activesupport";\n' +
        "export class Relation {}\n" +
        "include(Relation, QM);\n";
      const { text } = virtualize(src, "relation.ts");
      expect(text).not.toMatch(/import type \{ Included as __TrailsIncluded \}/);
      expect(text).not.toMatch(/interface Relation extends __TrailsIncluded/);
    }
  });

  test("does not inject the __TrailsIncluded import when every target has a user interface", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      'import { FinderMethods } from "./finder-methods.js";\n' +
      "export class Relation<T> {}\n" +
      "export interface Relation<T> { find(...args: unknown[]): Promise<T>; }\n" +
      "include(Relation, FinderMethods);\n";
    const { text } = virtualize(src, "relation.ts");
    expect(text).not.toMatch(/__TrailsIncluded/);
  });

  test("accepts `include as include` (local binding still `include`)", () => {
    const src =
      'import { include as include } from "@blazetrails/activesupport";\n' +
      'import { QM } from "./qm.js";\n' +
      "export class Relation {}\n" +
      "include(Relation, QM);\n";
    const { text } = virtualize(src, "relation.ts");
    expect(text).toMatch(/interface Relation extends __TrailsIncluded<typeof QM>/);
  });

  test("re-virtualizing already-virtualized output does not re-inject", () => {
    const src =
      'import { include } from "@blazetrails/activesupport";\n' +
      'import { QM } from "./qm.js";\n' +
      "export class Relation {}\n" +
      "include(Relation, QM);\n";
    const once = virtualize(src, "relation.ts").text;
    const twice = virtualize(once, "relation.ts").text;
    expect(twice).toBe(once);
    expect(once.match(/__TrailsIncluded/g)?.length).toBeGreaterThan(0);
    expect(twice.match(/import type \{ Included as __TrailsIncluded \}/g)?.length).toBe(1);
    expect(twice.match(/interface Relation extends __TrailsIncluded<typeof QM>/g)?.length).toBe(1);
  });
});

describe("virtualize — attribute accessor pairs", () => {
  test("an attribute member is a get/set pair whose writer takes what the type casts", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static { this.attribute("published_at", "datetime"); }\n' +
      "}\n";
    const { text } = virtualize(src, "post.ts");
    expect(text).toMatch(/export interface Post \{/);
    expect(text).toMatch(/get published_at\(\):.*TimeWithZone.*date"\)\.Time;/);
    expect(text).toMatch(/set published_at\(value: .*date"\)\.Time \| string\);/);
  });

  test("an integer column's writer takes a number, a string or a bigint", () => {
    const { text } = virtualize("export class Post extends Base {}\n", "post.ts", {
      schemaColumnsByTable: { posts: { views: { type: "integer", null: false } } },
    });
    expect(text).toMatch(/set views\(value: number \| string \| bigint\);/);
  });

  test("a bigint column reads and writes as an integer of either size", () => {
    const { text } = virtualize("export class Blob extends Base {}\n", "blob.ts", {
      schemaColumnsByTable: parseSchemaTs(
        'ctx.createTable("blobs", {}, (t) => { t.bigint("byte_size", { null: false }); t.bigint("offset"); t.bigserial("position", { null: false }); });',
        "schema.ts",
      ),
    });
    for (const name of ["byte_size", "position"]) {
      expect(text).toContain(`get ${name}(): number | bigint;`);
      expect(text).toContain(`set ${name}(value: number | bigint | string);`);
    }
    expect(text).toContain("get offset(): (number | bigint) | null;");
    expect(text).toContain("set offset(value: (number | bigint) | null | string);");
  });

  test("a nullable column's writer takes null", () => {
    const { text } = virtualize("export class Post extends Base {}\n", "post.ts", {
      schemaColumnsByTable: { posts: { archived: { type: "boolean", null: true } } },
    });
    expect(text).toMatch(/set archived\(value: boolean \| null \| string \| number\);/);
  });

  test("an enum attribute's writer takes its labels and mapped values", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static {\n    this.enum("status", { draft: 0, archived: 1 });\n  }\n' +
      "}\n";
    const { text } = virtualize(src, "post.ts", {
      schemaColumnsByTable: { posts: { status: { type: "integer", null: true } } },
    });
    expect(text).toMatch(/get status\(\): "draft" \| "archived" \| null;/);
    expect(text).toMatch(/set status\(value: "draft" \| "archived" \| 0 \| 1 \| null\);/);
  });

  test("a type the registry does not know keeps an unknown writer", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static { this.attribute("money", "money"); }\n' +
      "}\n";
    expect(virtualize(src, "post.ts").text).toMatch(/set money\(value: unknown\);/);
  });

  test("a serialized column is typed unknown, not as its storage column", () => {
    const src =
      "export class Rfc extends Base {\n" +
      '  static { this.serialize("tags", { coder: JsonArray }); }\n' +
      "}\n";
    const { text } = virtualize(src, "rfc.ts", {
      schemaColumnsByTable: { rfcs: { tags: { type: "text", null: true } } },
    });
    expect(text).toMatch(/get tags\(\): unknown;/);
    expect(text).toMatch(/set tags\(value: unknown\);/);
  });

  test("a named primary key with the default type is a PrimaryKeyValue", () => {
    const { text } = virtualize("export class Region extends Base {}\n", "region.ts", {
      schemaColumnsByTable: { regions: { code: { type: "bigint", null: false, primaryKey: 0 } } },
    });
    expect(text).toMatch(/get code\(\): string \| number \| bigint \| null \| undefined;/);
  });
});

describe("virtualize — dirty attribute methods", () => {
  const run = (body: string, extra = ""): string =>
    virtualize(
      `export class Story extends Base {\n${extra}  static {\n${body}  }\n}\n`,
      "story.ts",
      { schemaColumnsByTable: { stories: { title: { type: "string", null: false } } } },
    ).text;

  test("a column gets the dirty and query methods ActiveModel::Dirty defines", () => {
    const text = run("");
    expect(text).toMatch(/titleWas\(\): string;/);
    expect(text).toMatch(/titleChanged\(options\?: .*\): boolean \| undefined;/);
    expect(text).toMatch(/titleChange\(\): \[string, string\] \| null;/);
    expect(text).toMatch(/titleWillChange\(\): unknown;/);
    expect(text).toMatch(/titlePreviouslyWas\(\): string;/);
    expect(text).toMatch(/restoreTitle\(\): void;/);
    expect(text).toMatch(/clearTitleChange\(\): void;/);
  });

  test("a column gets the methods ActiveRecord::AttributeMethods::Dirty defines", () => {
    const text = run("");
    expect(text).toMatch(/titleBeforeLastSave\(\): string;/);
    expect(text).toMatch(/savedChangeToTitle\(\): \[string, string\] \| null;/);
    expect(text).toMatch(/isSavedChangeToTitle\(options\?: .*\): boolean \| undefined;/);
    expect(text).toMatch(/isWillSaveChangeToTitle\(options\?: .*\): boolean \| undefined;/);
    expect(text).toMatch(/titleChangeToBeSaved\(\): \[string, string\] \| null;/);
    expect(text).toMatch(/titleInDatabase\(\): string;/);
  });

  test("an alias gets the family under its own name", () => {
    const text = run('    this.aliasAttribute("heading", "title");\n');
    expect(text).toMatch(/headingWas\(\): string;/);
    expect(text).toMatch(/savedChangeToHeading\(\): \[string, string\] \| null;/);
  });

  test("an enum-narrowed attribute's methods use the narrowed type", () => {
    const text = run(
      '    this.attribute("status", "string");\n    this.enum("status", ["open", "closed"]);\n',
    );
    expect(text).toMatch(/statusWas\(\): "open" \| "closed";/);
  });

  test("a member the class declares wins", () => {
    const text = run("", "  declare titleWas: () => number;\n");
    expect(text).not.toMatch(/titleWas\(\)/);
    expect(text).toMatch(/titleChanged\(/);
  });

  test("a serialized column has its attribute methods typed unknown", () => {
    const text = run('    this.serialize("title", { coder: JsonArray });\n');
    expect(text).toMatch(/get title\(\): unknown;/);
    expect(text).toMatch(/titleWas\(\): unknown;/);
  });

  test("an enum over a serialized column reads as its labels", () => {
    const text = run(
      '    this.serialize("title", { coder: JsonArray });\n    this.enum("title", ["a", "b"]);\n',
    );
    expect(text).toMatch(/get title\(\): "a" \| "b";/);
  });

  test("a negative mapped enum value is a writer input", () => {
    const text = run('    this.enum("title", { hidden: -1, shown: 1 });\n');
    expect(text).toMatch(/set title\(value: "hidden" \| "shown" \| -1 \| 1\);/);
  });

  test("an association gets no dirty methods", () => {
    expect(run('    this.belongsTo("author");\n')).not.toMatch(/authorWas/);
  });

  test("a default-exported class keeps the plain declare form", () => {
    const src =
      "export default class Post extends Base {\n" +
      '  static { this.attribute("title", "string"); }\n' +
      "}\n";
    const { text } = virtualize(src, "post.ts");
    expect(text).toContain("declare title: string;");
    expect(text).not.toMatch(/interface Post/);
  });
});

describe("virtualize — idempotence", () => {
  test("re-virtualizing the output skips members already declared", () => {
    const src =
      "export class Post extends Base {\n" +
      '  static { this.attribute("title", "string"); }\n' +
      "}\n";
    const once = virtualize(src, "post.ts").text;
    const twice = virtualize(once, "post.ts").text;
    expect(twice).toBe(once);
  });
});

const ACTIVE_RECORD_BASE_KEY = "/node_modules/@blazetrails/activerecord/dist/base.d.ts#Base";

describe("virtualize — missingTables", () => {
  const schema = { posts: { title: "string" } };
  const missing = (...files: string[]): string[] => {
    const models: ModelTable[] = [];
    const fileName = (i: number): string => (i === 0 ? "m.ts" : `m${i}.ts`);
    const modelSuperKeys = new Map<string, string>();
    files.forEach((src, i) => {
      for (const [, name, parent] of src.matchAll(/class (\w+) extends (\w+)/g)) {
        const declared = files.findIndex((other) => other.includes(`class ${parent} `));
        const parentFile = declared === -1 ? "elsewhere.ts" : fileName(declared);
        modelSuperKeys.set(
          `${fileName(i)}#${name}`,
          parent === "Base" ? ACTIVE_RECORD_BASE_KEY : `${parentFile}#${parent}`,
        );
      }
    });
    files.forEach((src, i) =>
      virtualize(src, fileName(i), {
        baseNames: ["Base", "ApplicationRecord", "Article", "Post"],
        modelSuperKeys,
        schemaColumnsByTable: schema,
        onModel: (m) => models.push(m),
      }),
    );
    return missingTables(models, schema).map((m) => `${m.className}:${m.tableName}:${m.fileName}`);
  };

  test("warns for a model whose table is in no schema", () => {
    expect(missing("export class PullRequest extends Base {}\n")).toEqual([
      "PullRequest:pull_requests:m.ts",
    ]);
  });

  test("does not warn for a model marked no-schema or skip", () => {
    expect(
      missing("/** @trails-typegen no-schema */\nexport class PullRequest extends Base {}\n"),
    ).toEqual([]);
    expect(
      missing("/** @trails-typegen skip */\nexport class PullRequest extends Base {}\n"),
    ).toEqual([]);
  });

  test("does not warn for an abstract class", () => {
    expect(
      missing(
        "export class Hub extends Base {\n  static {\n    this.abstractClass = true;\n  }\n}\n",
      ),
    ).toEqual([]);
  });

  test("reads tableName assigned in a static block", () => {
    const src =
      "export class Article extends Base {\n" +
      '  static {\n    this.tableName = "posts";\n  }\n' +
      "}\n";
    expect(missing(src)).toEqual([]);
    const { text } = virtualize(src, "m.ts", { schemaColumnsByTable: schema });
    expect(text).toMatch(/get title\(\): string;/);
  });

  test("does not warn for a model whose tableName is not a literal", () => {
    expect(
      missing(
        'export class Stat extends Base {\n  static {\n    this.tableName = prefix + "stats";\n  }\n}\n',
      ),
    ).toEqual([]);
  });

  test("ignores Object.prototype keys when looking up a table", () => {
    expect(
      missing('export class Constructor extends Base {\n  static tableName = "constructor";\n}\n'),
    ).toEqual(["Constructor:constructor:m.ts"]);
  });

  test("does not warn for an STI subclass of a model whose table is known", () => {
    expect(
      missing("export class Post extends Base {}\nexport class Draft extends Post {}\n"),
    ).toEqual([]);
  });

  test("resolves an STI subclass's table through a base class in another file", () => {
    const base = 'export class Article extends Base {\n  static tableName = "posts";\n}\n';
    const sub = "export class Draft extends Article {}\n";
    expect(missing(sub, base)).toEqual([]);
  });

  test("does not warn when the base class is in no processed file", () => {
    expect(missing("export class Draft extends Article {}\n")).toEqual([]);
  });

  test("resolves the table below an abstract class in another file", () => {
    const abstract =
      "export class ApplicationRecord extends Base {\n  static {\n    this.abstractClass = true;\n  }\n}\n";
    expect(missing("export class Post extends ApplicationRecord {}\n", abstract)).toEqual([]);
    expect(missing("export class Comment extends ApplicationRecord {}\n", abstract)).toEqual([
      "Comment:comments:m.ts",
    ]);
  });

  test("resolves the table below a primaryAbstractClass() class", () => {
    const abstract =
      "export class ApplicationRecord extends Base {\n  static {\n    this.primaryAbstractClass();\n  }\n}\n";
    expect(missing(abstract)).toEqual([]);
    expect(missing("export class Post extends ApplicationRecord {}\n", abstract)).toEqual([]);
  });

  test("a no-schema model keeps its synthesized associations", () => {
    const src =
      "/** @trails-typegen no-schema */\n" +
      'export class PullRequest extends Base {\n  static { this.hasMany("posts"); }\n}\n';
    expect(virtualize(src, "m.ts").text).toContain("declare posts:");
  });
});

describe("virtualize — aliasAttribute", () => {
  const run = (body: string, extra = ""): string =>
    virtualize(
      `export class Story extends Base {\n${extra}  static {\n${body}  }\n}\n`,
      "story.ts",
      { schemaColumnsByTable: { stories: { pr_number: "integer" } } },
    ).text;

  test("aliases a schema column", () => {
    const text = run('    this.aliasAttribute("prNumber", "pr_number");\n');
    expect(text).toMatch(/get prNumber\(\): number;/);
    expect(text).toMatch(/set prNumber\(value: number \| string \| bigint\);/);
  });

  test("aliases an attribute() call", () => {
    const text = run(
      '    this.attribute("title", "string");\n    this.aliasAttribute("heading", "title");\n',
    );
    expect(text).toMatch(/get heading\(\): string;/);
  });

  test("aliases a hand-declared member", () => {
    const text = run('    this.aliasAttribute("label", "name");\n', "  declare name: string;\n");
    expect(text).toMatch(/get label\(\): string;/);
  });

  test("an enum-narrowed attribute keeps its narrowed type under the alias", () => {
    const text = run(
      '    this.attribute("status", "string");\n' +
        '    this.enum("status", { open: 0, closed: 1 });\n' +
        '    this.aliasAttribute("state", "status");\n',
    );
    expect(text).toMatch(/get state\(\): "open" \| "closed";/);
  });

  test("an alias of an unknown attribute synthesizes nothing", () => {
    expect(run('    this.aliasAttribute("ghost", "missing");\n')).not.toMatch(/get ghost/);
  });

  test("an alias of an alias resolves regardless of source order", () => {
    const text = run(
      '    this.aliasAttribute("prNo", "prNumber");\n' +
        '    this.aliasAttribute("prNumber", "pr_number");\n',
    );
    expect(text).toMatch(/get prNo\(\): number;/);
  });

  test("an existing member wins over the alias", () => {
    const text = run(
      '    this.aliasAttribute("prNumber", "pr_number");\n',
      "  declare prNumber: string;\n",
    );
    expect(text).not.toMatch(/get prNumber/);
  });
});

describe("schema scopes and non-model bases", () => {
  const scoped = new Map([["StatsSyncRecord", { pull_requests: { title: "string" } }]]);

  test("takes its model classes from the caller, not from the name Base", () => {
    const source = `import { Base } from "./base.js";\nexport class Post extends Record {}\nexport class Plain extends Base {}\n`;
    const seen: string[] = [];
    const { text } = virtualize(source, "app/models/post.ts", {
      isModelClass: (cls) => cls.name?.text === "Post",
      schemaColumnsByTable: { posts: { title: "string" }, plains: { name: "string" } },
      onModel: (m) => seen.push(m.className),
    });
    expect(seen).toEqual(["Post"]);
    expect(text).toContain("get title()");
    expect(text).not.toContain("get name()");
  });

  test("applies a scoped schema to a descendant of its base, across files", () => {
    const source = `export class PullRequest extends StatsSyncRecord {}\n`;
    const { text } = virtualize(source, "app/models/stats-sync/pull-request.ts", {
      baseNames: ["Base", "StatsSyncRecord"],
      schemaColumnsByTable: { pull_requests: { other: "string" } },
      schemaScopes: scoped,
      modelSuperKeys: new Map([
        [
          "app/models/stats-sync/pull-request.ts#PullRequest",
          "app/models/stats-sync-record.ts#StatsSyncRecord",
        ],
        [
          "app/models/stats-sync-record.ts#StatsSyncRecord",
          "app/models/application-record.ts#ApplicationRecord",
        ],
      ]),
    });
    expect(text).toContain("title");
    expect(text).not.toContain("other");
  });

  test("keeps a scoped schema from a model outside its base", () => {
    const source = `export class PullRequest extends Stats {}\n`;
    const { text } = virtualize(source, "app/models/pull-request.ts", {
      baseNames: ["Base", "Stats"],
      schemaScopes: scoped,
    });
    expect(text).not.toContain("title");
  });

  test("reports a missing table against the model's scoped schema only", () => {
    const model = (className: string, superName: string, abstract = false) => ({
      className,
      superName,
      dynamicTableName: false,
      abstract,
      optedOut: false,
      fileName: `${className}.ts`,
    });
    const models = [
      model("StatsSyncRecord", "Base", true),
      model("PullRequest", "StatsSyncRecord"),
      model("WorkflowRun", "StatsSyncRecord"),
    ];
    expect(missingTables(models, { workflow_runs: {} }, scoped).map((m) => m.className)).toEqual([
      "WorkflowRun",
    ]);
  });
});

test("scopes each of two same-named models by its own superclass", () => {
  const model = (superName: string, fileName: string) => ({
    className: "PullRequest",
    superName,
    superKey: ACTIVE_RECORD_BASE_KEY,
    dynamicTableName: false,
    abstract: false,
    optedOut: false,
    fileName,
  });
  const models = [model("Stats", "a.ts"), model("StatsSyncRecord", "b.ts")];
  const scopes = new Map([["StatsSyncRecord", { pull_requests: {} }]]);
  expect(missingTables(models, {}, scopes).map((m) => m.fileName)).toEqual(["a.ts"]);
});

test("resolves same-named intermediates to their own parents by class identity", () => {
  const model = (
    className: string,
    fileName: string,
    superName: string,
    superKey: string,
    abstract = false,
  ) => ({
    className,
    superName,
    superKey,
    dynamicTableName: false,
    abstract,
    optedOut: false,
    fileName,
  });
  const models = [
    model("Record", "hub/record.ts", "Hub", "base.ts#Hub", true),
    model("Record", "stats/record.ts", "StatsSyncRecord", "base.ts#StatsSyncRecord", true),
    model("PullRequest", "hub/pull-request.ts", "Record", "hub/record.ts#Record"),
    model("PullRequest", "stats/pull-request.ts", "Record", "stats/record.ts#Record"),
  ];
  const scopes = new Map([["StatsSyncRecord", { pull_requests: {} }]]);
  expect(missingTables(models, {}, scopes).map((m) => m.fileName)).toEqual(["hub/pull-request.ts"]);
});

describe("virtualize — constructor", () => {
  test("types an instance's constructor as its own class", async () => {
    const { default: ts5 } = await import("typescript-5");
    const src =
      "declare class Base { static includeRootInJson: boolean | string; }\n" +
      "interface Base { constructor: typeof Base; }\n" +
      "export class Post extends Base {\n" +
      "  static override includeRootInJson = true as const;\n" +
      "  constructor() { super(); }\n" +
      "}\n" +
      "export class Plain extends Base {}\n" +
      "type Root<T extends Base> = T['constructor']['includeRootInJson'];\n" +
      "export const rooted: true = new Post().constructor.includeRootInJson;\n" +
      "export const viaThis: Root<Post> = true;\n" +
      "export const plain: Root<Plain> = 'x';\n";
    const { text } = virtualize(src, "/m/post.ts");
    expect(text).toContain("constructor: typeof Post;");
    const options = { strict: true, noEmit: true, noLib: true, types: [] };
    const host = ts5.createCompilerHost(options, true);
    host.readFile = (name) => (name === "/m/post.ts" ? text : undefined);
    host.fileExists = (name) => name === "/m/post.ts";
    host.getSourceFile = (name, version) =>
      name === "/m/post.ts" ? ts5.createSourceFile(name, text, version, true) : undefined;
    const program = ts5.createProgram({ rootNames: ["/m/post.ts"], options, host });
    const messages = program
      .getSemanticDiagnostics()
      .map((d) => ts5.flattenDiagnosticMessageText(d.messageText, "\n"));
    expect(messages.filter((m) => /includeRootInJson|assignable/.test(m))).toEqual([]);
  });
});

describe("virtualize — a polymorphic belongs_to beside an app model named Base", () => {
  test("each reader gets its own type", () => {
    const source =
      'import { Base } from "./admin/base.js";\n' +
      "export class Comment extends ApplicationRecord {\n" +
      "  static {\n" +
      '    this.belongsTo("commentable", { polymorphic: true });\n' +
      '    this.belongsTo("base");\n' +
      "  }\n" +
      "}\n";
    const { text } = virtualize(source, "/app/models/comment.ts", {
      baseNames: ["ApplicationRecord"],
    });
    expect(text).toContain(
      `get commentable(): import("@blazetrails/activerecord").Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activerecord").Base | null, ".includes('commentable') in the controller, typed Preloaded<Comment, 'commentable'>">;`,
    );
    expect(text).toContain(
      `get base(): Base | null | import("@blazetrails/activerecord").AssociationNotLoaded<Base | null, ".includes('base') in the controller, typed Preloaded<Comment, 'base'>">;`,
    );
  });
});

describe("virtualize — a column an in-file ancestor declares", () => {
  test("a child on the same table does not redeclare it as an accessor", () => {
    const src =
      "export class Developer extends Base {\n" +
      "  declare legacy_updated_at: any;\n" +
      '  static override tableName = "developers";\n' +
      "}\n" +
      "export class SubDeveloper extends Developer {\n" +
      '  static override tableName = "developers";\n' +
      "}\n";
    const { text } = virtualize(src, "developer.ts", {
      baseNames: ["Base", "Developer"],
      schemaColumnsByTable: { developers: { legacy_updated_at: "datetime", name: "string" } },
    });
    expect(text).not.toMatch(/legacy_updated_at\(\)/);
    expect(text.match(/get name\(\): string;/g)?.length).toBe(2);
  });
});

describe("virtualize — aasm", () => {
  const model = (body: string, before = "", name = "Job", parent = "Base"): string =>
    `${before}export class ${name} extends ${parent} {\n  static {\n    ${body}\n  }\n}\n`;
  const textOf = (body: string, before = ""): string =>
    virtualize(model(body, before), "job.ts").text;
  const shapes = (text: string): string[] =>
    [...text.matchAll(/(?:Omit<| extends )__TrailsAASMMethods<\{ (.*?) \}>/g)].map((m) => m[1]);
  const statics = (text: string): string[] =>
    [...text.matchAll(/declare static (?:readonly )?(\w+):/g)].map((m) => m[1]);

  test.each([
    [
      "states and events",
      `this.aasm((a) => { a.state("on", "off", { initial: true }); a.event("flip", () => {}); });`,
      [`state: "on" | "off"; event: "flip"`],
    ],
    [
      "names that are not literals",
      `this.aasm((a) => { a.state(NAME, "on"); a.event(NAME); });`,
      [`state: "on"; event: never`],
    ],
    [
      "a namespace that is the machine's name",
      `this.aasm("alarm", { namespace: true }, (a) => { a.state("on"); });`,
      [`namespace: "alarm"; state: "on"; event: never`],
    ],
    [
      "a machine opened twice",
      `this.aasm({ namespace: "x" }, (a) => { a.state("on"); }); this.aasm((a) => { a.state("off"); });`,
      [`namespace: "x"; state: "on" | "off"; event: never`],
    ],
    [
      "a namespace given when the machine is reopened",
      `this.aasm((a) => { a.state("on"); }); this.aasm({ namespace: "x" }, (a) => { a.state("off"); });`,
      [`state: "on"; event: never`, `namespace: "x"; state: "off"; event: never`],
    ],
    [
      "a namespace taken back when the machine is reopened",
      `this.aasm({ namespace: "x" }); this.aasm({ namespace: false }, (a) => { a.state("on"); });`,
      [`state: "on"; event: never`],
    ],
    [
      "a namespace that is not a literal",
      `this.aasm({ namespace }, (a) => { a.state("on"); });`,
      [],
    ],
    ["a machine name that is not a literal", `this.aasm(NAME, (a) => { a.state("on"); });`, []],
  ])("reads %s", (_name, body, expected) => {
    expect(shapes(textOf(body))).toEqual(expected);
  });

  test.each([
    ["AASMMethods<Shape>", ""],
    ["M<Shape>", `import type { AASMMethods as M } from "@blazetrails/aasm";\n`],
    ["Machine", `type Machine = AASMMethods<{ state: "on"; event: never }>;\n`],
  ])("leaves out the methods when the model extends %s", (line, before) => {
    const text = textOf(
      `this.aasm((a) => { a.state("on"); });`,
      `${before}export interface Job extends ${line} {}\n`,
    );
    expect(text).not.toContain("__TrailsAASMMethods");
    expect(statics(text)).toEqual(["aasm", "STATE_ON", "on"]);
  });

  test("declares the constants and scopes the machine defines", () => {
    expect(
      statics(
        textOf(
          `this.aasm({ namespace: "car" }, (a) => { a.state("for_sale", "new"); });` +
            `this.aasm("b", { createScopes: false }, (a) => { a.state("on"); });`,
        ),
      ),
    ).toEqual([
      "aasm",
      "STATE_CAR_FOR_SALE",
      "carForSale",
      "forSale",
      "STATE_CAR_NEW",
      "carNew",
      "STATE_ON",
    ]);
  });

  test("declares no scope for a state named like a class method of several words", () => {
    expect(
      statics(textOf(`this.aasm((a) => { a.state("find_by", "insert_all", "off"); });`)),
    ).toEqual(["aasm", "STATE_FIND_BY", "STATE_INSERT_ALL", "STATE_OFF", "off"]);
  });

  test("leaves another macro's scope over the superclass's", () => {
    const text = virtualize(
      model(`this.scope("withRichTextBody", (rel, id: number) => rel);`, "", "Post") +
        model(`this.hasRichText("body");`, "", "Draft", "Post"),
      "post.ts",
      { baseNames: ["Base", "Post"] },
    ).text;
    expect(statics(text.slice(text.indexOf("class Draft")))).toEqual([
      "withRichTextBody",
      "withRichTextBodyAndEmbeds",
    ]);
  });

  test("declares a macro's scope over a static method of the superclass", () => {
    const parent = `export class Post extends Base {\n  static withRichTextBody(id: number) {}\n}\n`;
    const child = model(`this.hasRichText("body");`, "", "Draft", "Post");
    const declared = ["withRichTextBody", "withRichTextBodyAndEmbeds"];
    const together = virtualize(parent + child, "post.ts", { baseNames: ["Base", "Post"] }).text;
    expect(statics(together.slice(together.indexOf("class Draft")))).toEqual(declared);
    using retained = tsApi().createSourceFile("post.ts", parent);
    const classes = declaringClasses(retained.sourceFile);
    const superKeys = new Map([
      ["draft.ts#Draft", "post.ts#Post"],
      ["post.ts#Post", "base.ts#Base"],
    ]);
    const apart = virtualize(child, "draft.ts", {
      baseNames: ["Post"],
      inheritedDeclarations: inheritedDeclarations(
        superKeys,
        () => classes,
        undefined,
        undefined,
        MACROS,
      ),
    }).text;
    expect(statics(apart)).toEqual(declared);
  });

  const SCOPE = `this.scope("withRichTextBody", function (id: number) { return this; });`;
  const SCOPED = `this.hasRichText("body");`;
  test.each([
    ["a scope after a macro's", SCOPED + SCOPE, "id: number"],
    ["a macro's scope after a scope", SCOPE + SCOPED, ""],
    [
      "a scope after a scope",
      `this.scope("withRichTextBody", (rel) => rel);` + SCOPE,
      "id: number",
    ],
  ])("types %s on the class and on its relations", (_name, body, params) => {
    const { text } = virtualize(model(body, "", "Post"), "post.ts");
    expect(statics(text).filter((name) => name === "withRichTextBody")).toHaveLength(1);
    const given = (pattern: RegExp): string[] =>
      [...text.matchAll(pattern)].map((m) => m[1].replace(/^, /, ""));
    expect(given(/declare static withRichTextBody: .*?\(this: __Class(.*?)\):/g)).toEqual([params]);
    expect(given(/ withRichTextBody<__Relation .*?\(this: __Relation(.*?)\):/g)).toEqual([params]);
  });

  test("creates no scope over another macro's of the class", () => {
    const machine = `this.aasm((a) => { a.state("with_rich_text_body"); });`;
    const scope = (body: string): string =>
      /declare static withRichTextBody: .*/.exec(
        virtualize(model(body, "", "Post"), "post.ts", {
          modelMacros: modelMacros([
            aasm,
            { noted: () => ({ scopes: [{ name: "withRichTextBody", params: ["id: number"] }] }) },
          ]),
        }).text,
      )![0];
    expect(scope(`this.noted(); ${machine}`)).toContain("id: number");
    expect(scope(`${machine} this.noted();`)).toContain("id: number");
  });

  test("creates scopes again once a reopened machine asks for them", () => {
    const text = textOf(
      `this.aasm({ createScopes: false }, (a) => { a.state("on"); });` +
        `this.aasm({ createScopes: true }, (a) => { a.state("off"); });`,
    );
    expect(statics(text)).toEqual(["aasm", "STATE_ON", "STATE_OFF", "off"]);
  });

  test("leaves the methods in when the model extends another package's AASMMethods", () => {
    const text = textOf(
      `this.aasm((a) => { a.state("on"); });`,
      `import type { AASMMethods } from "elsewhere";\nexport interface Job extends AASMMethods {}\n`,
    );
    expect(shapes(text)).toEqual([`state: "on"; event: never`]);
  });

  test.each([
    ["a method", "static on() {}\n  static {}", ""],
    ["a scope", `static { this.scope("on", (rel) => rel); }`, ""],
    ["a method, though skipped,", "static on(id: number) {}", "/** @trails-typegen skip */\n"],
    [
      "a scope, though skipped,",
      `static { this.scope("on", (rel) => rel); }`,
      "/** @trails-typegen skip */\n",
    ],
  ])("creates no scope over %s of the superclass", (_name, body, marker) => {
    const parent = `${marker}export class Job extends Base {\n  ${body}\n}\n`;
    const child = model(`this.aasm((a) => { a.state("on", "off"); });`, "", "NightJob", "Job");
    const own = ["aasm", "STATE_ON", "STATE_OFF", "off"];
    const together = virtualize(parent + child, "job.ts", { baseNames: ["Base", "Job"] }).text;
    expect(statics(together.slice(together.indexOf("class NightJob")))).toEqual(own);

    using retained = tsApi().createSourceFile("job.ts", parent);
    using retainedChild = tsApi().createSourceFile("night.ts", child);
    const classes = new Map([
      ["job.ts", declaringClasses(retained.sourceFile)],
      ["night.ts", declaringClasses(retainedChild.sourceFile)],
    ]);
    const superKeys = new Map([
      ["night.ts#NightJob", "job.ts#Job"],
      ["job.ts#Job", "base.ts#Base"],
    ]);
    const macros = modelMacros([aasm]);
    const apart = virtualize(child, "night.ts", {
      baseNames: ["Job"],
      inheritedDeclarations: inheritedDeclarations(
        superKeys,
        (file) => classes.get(file),
        undefined,
        undefined,
        macros,
      ),
    }).text;
    expect(statics(apart)).toEqual(own);
  });

  test("leaves a scope the model writes to the model", () => {
    const text = textOf(
      `this.aasm((a) => { a.state("on"); }); this.scope("on", (rel, id: number) => rel);`,
    );
    expect(statics(text)).toEqual(["aasm", "STATE_ON", "on"]);
    expect(text.match(/ on<.*id: number/g)).toHaveLength(1);
    expect(text).toMatch(/declare static on: .*id: number/);
  });

  test("knows every class method, for which aasm creates no scope", () => {
    const names = new Set<string>(["new"]);
    for (let k: object = Base; k !== Function.prototype; k = Object.getPrototypeOf(k)) {
      for (const name of Object.getOwnPropertyNames(k))
        if (/^[a-z][A-Za-z]*$/.test(name)) names.add(name);
    }
    expect([...names].filter((name) => !CLASS_METHODS.has(name))).toEqual([]);
  });

  test("a subclass keeps the namespace of the machine it reopens", () => {
    const text =
      model(`this.aasm({ namespace: "x", createScopes: false }, (a) => { a.state("on"); });`) +
      model(`this.aasm((a) => { a.state("off"); });`, "", "NightJob", "Job");
    const virtualized = virtualize(text, "job.ts", { baseNames: ["Base", "Job"] }).text;
    expect(shapes(virtualized)).toEqual([
      `namespace: "x"; state: "on"; event: never`,
      `namespace: "x"; state: "off"; event: never`,
    ]);
    expect(statics(virtualized)).toEqual(["aasm", "STATE_X_ON", "aasm", "STATE_X_OFF"]);
  });
});
