import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import ts5 from "typescript-5";
import { appModelsPlugin, init } from "../../lib/ts-plugin.js";
import { registeredMacros } from "../../lib/tsc-wrapper/registered-macros.js";
import {
  CONSTANT,
  METHOD_CALL,
  modelMacros,
  readIncludeCall,
  UNKNOWN,
  type MacroBlock,
  type MacroModel,
  type ModelMacro,
} from "../../lib/type-virtualization/model-macros.js";
import { createArModelsPlugin } from "../../lib/tsc-wrapper/ar-models-plugin.js";
import {
  declaringClasses,
  inheritedDeclarations,
  type InheritedDeclarations,
} from "../../lib/type-virtualization/inherited-declarations.js";
import { virtualize } from "../../lib/type-virtualization/virtualize.js";
import { collectImportedBaseDescendants } from "../../lib/type-virtualization/import-extends-walker.js";
import { collectBaseDescendants } from "../../lib/type-virtualization/transitive-extends-walker.js";

const hasPaperTrail: ModelMacro = ([options]) => {
  const { versions = "versions" } =
    options === UNKNOWN ? { versions: UNKNOWN } : ((options ?? {}) as { versions?: unknown });
  return {
    interfaces: [{ from: "@blazetrails/paper-trail", name: "PaperTrail.Model.InstanceMethods" }],
    members: [
      ...(typeof versions === "string" ? [{ name: versions, type: "Version[]" }] : []),
      { name: "paperTrailOptions", type: "object", static: true },
    ],
  };
};

const model = (body: string, before = "", member = ""): string =>
  `${before}export class Post extends Base {\n  ${member}static {\n    ${body}\n  }\n}\n`;

function generated(text: string, ...registrations: Record<string, unknown>[]): string {
  return virtualize(text, "post.ts", {
    isModelClass: () => true,
    modelMacros: modelMacros(registrations),
  }).text;
}

describe("a registered class macro", () => {
  test("names a member from its literal options", () => {
    const text = generated(model(`this.hasPaperTrail({ versions: "history" });`), {
      hasPaperTrail,
    });
    expect(text).toContain("declare history: Version[];");
    expect(text).toContain("declare static paperTrailOptions: object;");
    expect(text).toContain(
      'import type { PaperTrail as __TrailsPaperTrail } from "@blazetrails/paper-trail";',
    );
    expect(text).toContain(
      "export interface Post extends __TrailsPaperTrail.Model.InstanceMethods {",
    );
  });

  test.each([
    ["a variable", "{ versions: name }"],
    ["options in a variable", "options"],
    ["a shorthand", "{ versions }"],
    ["a template", "{ versions: `${name}s` }"],
    ["a call", "{ versions: String(name) }"],
  ])("leaves out only what %s names", (_, options) => {
    const text = generated(model(`this.hasPaperTrail(${options});`), { hasPaperTrail });
    expect(text).not.toContain("Version[]");
    expect(text).toContain("declare static paperTrailOptions: object;");
  });

  test("reads strings, numbers, booleans, null and arrays, and marks a spread unknown", () => {
    const seen: unknown[] = [];
    const audited: ModelMacro = (args) => {
      seen.push(...args);
      return {};
    };
    generated(model(`this.audited("a", -1, true, null, ["b"], { "c-d": false }, { ...rest });`), {
      audited,
    });
    expect(seen.slice(0, 7)).toEqual(["a", -1, true, null, ["b"], { "c-d": false }, UNKNOWN]);
  });

  test("reads the calls of a block on its receiver, and those of a block in them", () => {
    const seen: unknown[] = [];
    const read = (arg: unknown): unknown =>
      typeof arg === "function"
        ? (arg as MacroBlock)().map(({ name, args }) => [name, ...args.map(read)])
        : arg;
    const machine: ModelMacro = (args) => {
      seen.push(args.map(read));
      return {};
    };
    generated(
      model(
        `this.machine("a", { b: () => 1, c: undefined }, (m) => {
          m.state("on", NAME);
          other.state("off");
          m.event("flip", (e) => { e.transitions({ from: "on" }); });
        });
        this.machine(define, undefined);`,
      ),
      { machine },
    );
    expect(seen[0]).toEqual([
      "a",
      { b: UNKNOWN, c: undefined },
      [
        ["state", "on", UNKNOWN],
        ["event", "flip", [["transitions", { from: "on" }]]],
      ],
    ]);
    expect(seen).toContainEqual([UNKNOWN, undefined]);
  });

  test("is given its calls on the class and on the classes above it", () => {
    const seen = new Map<string, MacroModel>();
    const machine: ModelMacro = (_args, given) => {
      seen.set(given.className, given);
      return {};
    };
    const post = model(`this.machine("a"); this.other("x"); this.machine("b");`);
    const draft = `class Draft extends Post { static { this.machine("c"); } }\n`;
    generated(post + draft, { machine });
    expect(seen.get("Post")).toMatchObject({ calls: [["a"], ["b"]], inheritedCalls: [] });
    expect(seen.get("Draft")).toMatchObject({ calls: [["c"]], inheritedCalls: [["a"], ["b"]] });
  });

  test("is given what can be read of its arguments, and the lines the model writes", () => {
    let seen: MacroModel | undefined;
    const machine: ModelMacro = (_args, given) => {
      seen = given;
      return {};
    };
    const written = `import type { Methods as M } from "x";\nexport interface Post extends M<{ name: "a"; state: "b" | "c" }> {}\n`;
    generated(
      model(
        `this.machine({ ...rest, [KEY]: "b", c: 1 }, any.except("d"), new Map([["e", "f"]]));`,
        written,
      ),
      { machine },
    );
    expect(seen!.calls).toEqual([[UNKNOWN, UNKNOWN, UNKNOWN]]);
    expect(seen!.partialCalls).toEqual([
      [
        { c: 1, [UNKNOWN]: [[], ["b"]] },
        { [METHOD_CALL]: { name: "except", args: ["d"] } },
        { [METHOD_CALL]: { name: "Map", args: [[["e", "f"]]] } },
      ],
    ]);
    expect(seen!.writtenInterfaces).toEqual([
      { name: "Methods", shape: { name: "a", state: UNKNOWN } },
    ]);
  });

  test("is given the file and name of a class the file declares or imports", () => {
    let seen: MacroModel | undefined;
    const machine: ModelMacro = (_args, given) => {
      seen = given;
      return {};
    };
    const imports = `import Log, { Audit, Trail as Renamed } from "./audit.js";\nconst other = Audit;\n`;
    const post = model(`this.machine(Post, Log, Audit, Renamed, other, Missing);`, imports);
    const audit = `export class Audit {}\nexport class Trail {}\nexport default class Entry {}\n`;
    const files = new Map([
      ["/app/post.ts", post.replace("{ Audit", "{ Base, Audit")],
      ["/app/audit.ts", `export { Base } from "@blazetrails/activerecord";\n${audit}`],
    ]);
    const { link, superKeys } = collectImportedBaseDescendants(ts5, files);
    const source = (file: string) => link.sources.find((s) => s.fileName === file)?.sourceFile;
    const inherited = inheritedDeclarations(
      superKeys,
      (file) => source(file) && declaringClasses(source(file)!, link),
      undefined,
      link,
      modelMacros([{ machine }]),
    );
    virtualize(files.get("/app/post.ts")!, "/app/post.ts", {
      isModelClass: () => true,
      inheritedDeclarations: inherited,
      modelMacros: modelMacros([{ machine }]),
    });
    const constant = (key: string) => ({ [CONSTANT]: key });
    expect(seen!.calls).toEqual([[UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN]]);
    expect(seen!.partialCalls).toEqual([
      [
        constant("/app/post.ts#Post"),
        constant("/app/audit.ts#Entry"),
        constant("/app/audit.ts#Audit"),
        constant("/app/audit.ts#Trail"),
        UNKNOWN,
        UNKNOWN,
      ],
    ]);
  });

  test("is given the base class, below the last abstract one", () => {
    const seen: string[] = [];
    const machine: ModelMacro = (_args, { baseClass }) => {
      seen.push(baseClass);
      return {};
    };
    const below = (name: string, superName: string, body = ""): string =>
      `class ${name} extends ${superName} { static { ${body} this.machine(); } }\n`;
    const post = model("this.abstractClass = true;");
    const text =
      post + below("Draft", "Post") + below("Late", "Draft", "this.abstractClass = true;");
    generated(text + below("Later", "Late"), { machine });
    expect([...new Set(seen)]).toEqual(["Draft", "Later"]);
  });

  test.each([
    ["a concern", true, "id: number"],
    ["a module", false, ""],
  ])(
    "adds the scopes of %s that the superclass includes only if its hook runs",
    (_, included, params) => {
      const includesModel = readIncludeCall("own#Model");
      const include: ModelMacro = () => ({
        interfaces: [{ from: "own", name: "Model", included }],
        scopes: ["kept"],
      });
      const parent = {
        name: "ApplicationRecord",
        fileName: "/app/application-record.ts",
        calls: [includesModel],
        writtenInterfaces: [],
        abstract: true,
      };
      const { text } = virtualize(
        model(`this.scope("kept", function (id: number) { return this; });`),
        "/app/post.ts",
        {
          isModelClass: () => true,
          modelMacros: modelMacros([{ include }]),
          inheritedDeclarations: new Map([
            ["/app/post.ts#Post", { superclasses: [parent], includedCalls: [includesModel] }],
          ]),
        },
      );
      const given = [...text.matchAll(/declare static kept: .*?\(this: __Class(.*?)\):/g)];
      expect(given.map((m) => m[1].replace(/^, /, ""))).toEqual([params]);
    },
  );

  describe("that adds associations", () => {
    const BILLING = "/app/models/billing/invoice.ts";
    const constantTable = new Map(
      [
        ["Billing::Invoice", BILLING],
        ["Billing::InvoiceAudit", "/app/models/billing/invoice-audit.ts"],
        ["InvoiceAudit", "/app/models/invoice-audit.ts"],
        ["Post", "/app/models/post.ts"],
        ["Audit", "/app/models/audit.ts"],
      ].map(([cpath, fileName]) => [
        cpath,
        { fileName, exportName: cpath.slice(cpath.lastIndexOf(":") + 1) },
      ]),
    );
    const registry = new Set(
      [...constantTable.values()].map((r) => `${r.fileName}#${r.exportName}`),
    );
    const given = (className: string | { [CONSTANT]: string }): ModelMacro => {
      return () => ({ associations: [{ kind: "hasMany", name: "audits", className }] });
    };
    const constant = (key: string) => ({ [CONSTANT]: key });
    const AUDIT = constant("/app/models/audit.ts#Audit");

    function typed(
      text: string,
      audited: ModelMacro,
      inherited: InheritedDeclarations = {},
      table: typeof constantTable | undefined = constantTable,
      others: Record<string, InheritedDeclarations> = {},
    ): string {
      const plugin = createArModelsPlugin({
        modelKeys: registry,
        modelRegistry: registry,
        constantTable: table,
        modelMacros: modelMacros([{ audited }]),
        inheritedDeclarations: new Map([
          ["/app/models/post.ts#Post", inherited],
          ...Object.entries(others),
        ]),
      });
      return plugin.virtualize("/app/models/post.ts", text)!.ts;
    }

    test("types one whose class is a model, and leaves out the others", () => {
      const text = model(`this.audited();`);
      for (const table of [constantTable, undefined]) {
        expect(typed(text, given("Audit"), {}, table)).toMatch(/declare audits: .*Audit/);
        expect(typed(text, given("Missing"), {}, table)).not.toContain("declare audits");
      }
      for (const table of [constantTable, undefined]) {
        expect(typed(text, given(AUDIT), {}, table)).toContain('import("./audit.js").Audit');
        const missing = given(constant("/app/models/audit.ts#Missing"));
        expect(typed(text, missing, {}, table)).not.toContain("declare audits");
      }
      const own = given(constant("/app/models/post.ts#Post"));
      expect(typed(text, own)).toContain("AssociationProxy<Post>");
    });

    test("leaves one the model declares or inherits to that", () => {
      const own = model(`this.audited(); this.hasMany("audits", { className: "InvoiceAudit" });`);
      expect(typed(own, given(AUDIT))).toMatch(/declare audits: .*InvoiceAudit/);
      const call = { kind: "hasMany" as const, name: "audits", options: {} };
      const reflections = [{ fileName: BILLING, className: "Invoice", call }];
      expect(typed(model(`this.audited();`), given(AUDIT), { reflections })).not.toContain(
        "declare audits",
      );
    });

    test("leaves one the model writes a declare for to that", () => {
      const own = model(`this.audited();`, "", "declare audits: 1;\n  ");
      expect(typed(own, given(AUDIT))).not.toContain("AssociationProxy");
    });

    test("types one a concern's included hook adds", () => {
      const call = { kind: "macro" as const, name: "audited", args: [], partialArgs: [] };
      const included = { includedCalls: [{ ...call, extended: false }] };
      const text = (audited: ModelMacro): string => typed(model(""), audited, included);
      expect(text(given("Audit"))).toContain('import("./audit.js").Audit');
      expect(text(given(AUDIT))).toContain('import("./audit.js").Audit');
      expect(text(given(constant(`${BILLING}#InvoiceLine`)))).not.toContain("declare audits");
    });

    test("is a target that a subclass goes through", () => {
      const call = { kind: "macro" as const, name: "audited", args: [], partialArgs: [] };
      const invoice = {
        name: "Invoice",
        fileName: BILLING,
        calls: [{ ...call, extended: false }],
        writtenInterfaces: [],
        abstract: false,
      };
      const through = `this.hasMany("writers", { through: "audits", source: "owner" });`;
      const owner = {
        kind: "belongsTo" as const,
        name: "owner",
        options: { className: '"::Post"' },
      };
      const reflections = [{ fileName: "/app/models/audit.ts", className: "Audit", call: owner }];
      const text = typed(model(through), given(AUDIT), { superclasses: [invoice] }, constantTable, {
        "/app/models/audit.ts#Audit": { reflections },
      });
      expect(text).toMatch(/declare writers: .*AssociationProxy<(import\(".*"\)\.)?Post>/);
    });

    test("is a target that hasMany goes through without a source", () => {
      const owner = {
        kind: "belongsTo" as const,
        name: "owner",
        options: { className: '"::Post"' },
      };
      const reflections = [{ fileName: "/app/models/audit.ts", className: "Audit", call: owner }];
      const own = model(`this.audited(); this.hasMany("owners", { through: "audits" });`);
      const declared = {
        superclasses: [],
        declaring: [
          {
            name: "Post",
            fileName: "/app/models/post.ts",
            calls: [
              {
                kind: "macro" as const,
                name: "audited",
                args: [],
                partialArgs: [],
                extended: false,
              },
            ],
            writtenInterfaces: [],
            abstract: false,
          },
        ],
      };
      const text = typed(own, given(AUDIT), declared, constantTable, {
        "/app/models/audit.ts#Audit": { reflections },
      });
      expect(text).toMatch(/declare owners: .*AssociationProxy<(import\(".*"\)\.)?Post>/);
    });

    describe("whose class shares its name with another model", () => {
      const TOP_AUDIT = "/app/models/audit.ts";
      const BILLING_AUDIT = "/app/models/billing/audit.ts";
      const two = new Map([
        ["Post", { fileName: "/app/models/post.ts", exportName: "Post" }],
        ["Audit", { fileName: TOP_AUDIT, exportName: "Audit" }],
        ["Billing::Audit", { fileName: BILLING_AUDIT, exportName: "Audit" }],
        ["User", { fileName: "/app/models/user.ts", exportName: "User" }],
        ["Robot", { fileName: "/app/models/robot.ts", exportName: "Robot" }],
      ]);
      const keys = new Set([...two.values()].map((r) => `${r.fileName}#${r.exportName}`));
      const call = { kind: "macro" as const, name: "audited", partialArgs: [], extended: false };
      const calling = (name: string, fileName: string, from: string) => ({
        name,
        fileName,
        calls: [{ ...call, args: [from] }],
        writtenInterfaces: [],
        abstract: false,
      });
      const owner = (fileName: string, className: string) => ({
        reflections: [
          {
            fileName,
            className: "Audit",
            call: {
              kind: "belongsTo" as const,
              name: "owner",
              options: { className: `"::${className}"` },
            },
          },
        ],
      });
      const owners = (audited: ModelMacro, declared: InheritedDeclarations, text: string): string =>
        createArModelsPlugin({
          modelKeys: keys,
          modelRegistry: keys,
          constantTable: two,
          modelMacros: modelMacros([{ audited }]),
          inheritedDeclarations: new Map([
            ["/app/models/post.ts#Post", declared],
            [`${TOP_AUDIT}#Audit`, owner(TOP_AUDIT, "User")],
            [`${BILLING_AUDIT}#Audit`, owner(BILLING_AUDIT, "Robot")],
          ]),
        }).virtualize("/app/models/post.ts", text)!.ts;
      const through = `this.hasMany("owners", { through: "audits", source: "owner" });`;

      test("goes through the one the superclass adds first", () => {
        const audited: ModelMacro = (args, macroModel) =>
          given(args[0] === "top" ? "Billing::Audit" : "::Audit")(args, macroModel);
        const text = owners(
          audited,
          {
            superclasses: [calling("User", "/app/models/user.ts", "top")],
            declaring: [calling("Post", "/app/models/post.ts", "own")],
          },
          model(through),
        );
        expect(text).toMatch(/declare owners: .*Robot>/);
      });
    });

    test("is a target that hasMany goes through", () => {
      const through = `this.hasMany("authors", { through: "audits", source: "author" });`;
      const text = typed(model(`this.audited(); ${through}`), given(AUDIT));
      expect(text).toMatch(/declare authors: .*Audit\["author"\]/);
    });

    test("finds the class in the namespace of the base class", () => {
      const ofBase: ModelMacro = (args, macroModel) =>
        given(`${macroModel.baseClass}Audit`)(args, macroModel);
      const invoice = { name: "Invoice", fileName: BILLING, calls: [], writtenInterfaces: [] };
      const text = typed(model(`this.audited();`), ofBase, {
        superclasses: [{ ...invoice, abstract: false }],
      });
      expect(text).toContain('import("./billing/invoice-audit.js").InvoiceAudit');
    });
  });

  test("leaves out the static member that extend(this, …) types", () => {
    const machine: ModelMacro = () => ({
      members: [{ name: "machine", type: "Machine", static: true }],
    });
    const text = (call: string): string => generated(model(call), { machine });
    expect(text("extend(this, Macros).machine();")).not.toContain("declare static machine");
    expect(text("this.machine();")).toContain("declare static machine: Machine;");
  });

  test("leaves what an interface computes from its type argument to the model", () => {
    const machine: ModelMacro = () => ({
      interfaces: [{ from: "x", name: "Methods", typeArgument: `{ state: "on" }` }],
    });
    const text = generated(model(`this.machine();`, "", "isOn = true;\n  "), { machine });
    expect(text).toMatch(/extends Omit<__TrailsMethods<\{ state: "on" \}>, .*"isOn"/);
    const written = `import type { Methods as M } from "x";\nexport interface Post extends M<{ state: "on" }> {}\n`;
    expect(generated(model(`this.machine();`, written), { machine })).not.toContain(
      "__TrailsMethods",
    );
  });

  test("combines what several packages register under one name", () => {
    const from = (pkg: string): ModelMacro => {
      return () => ({ interfaces: [{ from: pkg, name: "Devise.Models.A" }], imports: [pkg] });
    };
    const text = generated(
      model(`this.devise("a");`),
      { devise: from("x") },
      { devise: from("y") },
    );
    expect(text).toContain('import type { Devise as __TrailsDevise } from "x";');
    expect(text).toContain('import type { Devise as __TrailsDevise1 } from "y";');
    expect(text).toContain('import type {} from "x";');
    expect(text).toContain("extends __TrailsDevise.Models.A, __TrailsDevise1.Models.A {");
  });

  test("leaves a member the model declares to the model", () => {
    const text = generated(
      model(`this.hasPaperTrail();`, "", "static paperTrailOptions = {};\n  "),
      { hasPaperTrail },
    );
    expect(text).not.toContain("declare static paperTrailOptions");
    expect(text).toContain("declare versions: Version[];");
  });

  test("adds nothing for a call no package registers", () => {
    const calls = [`this.hasPaperTrail();`, `this.toString();`];
    const [macro, other] = calls.map((call) => generated(model(call)).replace(call, ""));
    expect(macro).toBe(other);
  });
});

describe("registered packages", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  function write(file: string, text: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }

  function writePackage(dir: string, name: string, macro: string): void {
    const root = path.join(dir, name);
    const trails = { modelMacros: "./macros.js" };
    write(path.join(root, "package.json"), JSON.stringify({ name, type: "module", trails }));
    write(
      path.join(root, "macros.js"),
      `export const ${macro} = ([name]) => ({ members: [{ name, type: "string" }] });\n`,
    );
  }

  function writeApp(): { root: string; app: string } {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "model-macros-")));
    dirs.push(root);
    const app = path.join(root, "app");
    const dependencies = { own: "*", linked: "*", hoisted: "*", missing: "*", plain: "*" };
    write(path.join(app, "package.json"), JSON.stringify({ dependencies }));
    writePackage(path.join(app, "node_modules"), "own", "hasOwn");
    writePackage(path.join(app, "node_modules"), "unlisted", "hasUnlisted");
    writePackage(path.join(root, "node_modules"), "hoisted", "hasHoisted");
    writePackage(path.join(root, "packages"), "linked", "hasLinked");
    fs.symlinkSync(
      path.join(root, "packages/linked"),
      path.join(app, "node_modules/linked"),
      "dir",
    );
    write(path.join(app, "node_modules/plain/package.json"), JSON.stringify({ name: "plain" }));
    return { root, app };
  }

  test("are the ones in the app's package.json that name trails.modelMacros", () => {
    const { app } = writeApp();
    expect([...registeredMacros(app).keys()].sort()).toEqual(["hasHoisted", "hasLinked", "hasOwn"]);
    expect([...registeredMacros(path.join(app, "config")).keys()]).toHaveLength(3);
  });

  test("that cannot be loaded are named in the error", () => {
    const { app } = writeApp();
    write(path.join(app, "node_modules/own/macros.js"), 'throw new Error("no macros");\n');
    expect(() => registeredMacros(app)).toThrow(
      `trails.modelMacros of ${path.join(app, "node_modules/own/package.json")} could not be loaded: no macros`,
    );
  });

  test("include the package whose own models are checked", () => {
    const { app } = writeApp();
    const own = path.join(app, "node_modules/own");
    expect([...registeredMacros(path.join(own, "dx-tests")).keys()]).toEqual(["hasOwn"]);
  });

  test("are found once they are built", () => {
    const { app } = writeApp();
    const macros = path.join(app, "node_modules/own/macros.js");
    const source = fs.readFileSync(macros, "utf8");
    const loaded: Parameters<typeof registeredMacros>[1] = new Map();
    fs.rmSync(macros);
    expect(registeredMacros(app, loaded).has("hasOwn")).toBe(false);
    fs.writeFileSync(macros, source);
    expect(registeredMacros(app, loaded).has("hasOwn")).toBe(true);
  });

  test("type a subclass again when the superclass's arguments change", () => {
    const { app } = writeApp();
    write(
      path.join(app, "node_modules/own/macros.js"),
      `export const machine = (_args, { inheritedCalls }) => ({
        members: inheritedCalls.map(([block]) => ({
          name: typeof block === "function" ? block()[0].args[0] : "unread",
          type: "string",
        })),
      });\n`,
    );
    const job = path.join(app, "app/models/job.ts");
    const nightJob = path.join(app, "app/models/night-job.ts");
    const files: Record<string, string> = {
      [job]: model(
        `this.machine((m) => { m.state("on"); });`,
        'import { Base } from "@blazetrails/activerecord";\n',
      ).replace("Post", "Job"),
      [nightJob]: model(`this.machine();`, 'import { Job } from "./job.js";\n')
        .replace("Post", "NightJob")
        .replace("Base", "Job"),
    };
    const versions: Record<string, number> = {};
    let edits = 0;
    const host = {
      getScriptFileNames: () => Object.keys(files),
      getScriptVersion: (f: string) => String(versions[f] ?? 0),
      getProjectVersion: () => String(edits),
      getScriptSnapshot: (f: string) =>
        files[f] === undefined ? undefined : ts5.ScriptSnapshot.fromString(files[f]),
      readFile: (f: string) => files[f],
    } as unknown as ts5.LanguageServiceHost;
    init({ typescript: ts5 }).create({
      languageService: {} as ts5.LanguageService,
      languageServiceHost: host,
      project: { getCurrentDirectory: () => app },
      config: {},
    });
    const seen = new Set<string>();
    for (const [block, name] of [
      [`(m) => { m.state("on"); }`, "on"],
      [`(m) => { m.state("off"); }`, "off"],
      ["define", "unread"],
      ["{}", "unread"],
      ["{ namespace: undefined }", "unread"],
    ]) {
      files[job] = files[job].replace(/this\.machine\(.*\);/, () => `this.machine(${block});`);
      versions[job] = ++edits;
      seen.add(host.getScriptVersion(nightJob));
      const snapshot = host.getScriptSnapshot(nightJob)!;
      expect(snapshot.getText(0, snapshot.getLength())).toContain(`declare ${name}: string;`);
    }
    expect(seen.size).toBe(5);
  });

  test("have the models of their associations imported", () => {
    const { app } = writeApp();
    write(
      path.join(app, "node_modules/own/macros.js"),
      `export const audited = () => ({
        associations: [{ kind: "hasMany", name: "audits", className: "PostAudit" }],
      });\n`,
    );
    const base = 'import { Base } from "@blazetrails/activerecord";\n';
    const post = path.join(app, "app/models/post.ts");
    const files = new Map([
      [post, model(`this.audited();`, base)],
      [
        path.join(app, "app/models/post-audit.ts"),
        `${base}export class PostAudit extends Base {}\n`,
      ],
    ]);
    const plugin = appModelsPlugin(ts5, files, undefined, undefined, { root: app });
    const text = plugin.virtualize(post, files.get(post)!)!.ts;
    expect(text).toContain('import type { PostAudit } from "./post-audit.js";');
    expect(text).toContain(".AssociationProxy<PostAudit>;");
  });

  describe("that take a class", () => {
    const BASE = 'import { Base } from "@blazetrails/activerecord";\n';
    const klass = (name: string, body = "", superclass = "Base"): string =>
      `export class ${name} extends ${superclass} {\n  static {\n    ${body}\n  }\n}\n`;
    const THROUGH = `this.hasMany("owners", { through: "audits" });`;
    const AUDITED = `this.audited({ class: Audit }); ${THROUGH}`;
    const SOURCES: Record<string, string> = {
      "user.ts": BASE + klass("User"),
      "robot.ts": BASE + klass("Robot"),
      "audit.ts": BASE + klass("Audit", `this.belongsTo("owner", { className: "User" });`),
      "billing/audit.ts":
        BASE +
        klass("Audit", `this.belongsTo("owner", { className: "Robot" });`) +
        "export default Audit;\n",
      "barrel.ts": `export { Audit } from "./billing/audit.js";\n`,
      "plain.ts": "export class Audit {}\n",
      "entry.ts":
        BASE +
        klass("Inner", `this.belongsTo("owner", { className: "Robot" });`).replace("export ", "") +
        "export { Inner as Entry };\n",
      "aliased.ts":
        `${BASE}import { Entry } from "./entry.js";\n` +
        klass("Aliased", AUDITED.replace("Audit", "Entry")),
      "named.ts": `${BASE}import { Audit } from "./billing/audit.js";\n` + klass("Named", AUDITED),
      "top.ts": `${BASE}import { Audit } from "./audit.js";\n` + klass("Top", AUDITED),
      "renamed.ts":
        `${BASE}import { Audit as Renamed } from "./billing/audit.js";\n` +
        klass("Renamed1", AUDITED.replace("Audit", "Renamed")),
      "defaulted.ts":
        `${BASE}import Trail from "./billing/audit.js";\n` +
        klass("Defaulted", AUDITED.replace("Audit", "Trail")),
      "barreled.ts": `${BASE}import { Audit } from "./barrel.js";\n` + klass("Barreled", AUDITED),
      "sub.ts": `import { Named } from "./named.js";\n` + klass("Sub", THROUGH, "Named"),
      "concerns/audited.ts":
        `import { defineModule, included } from "@blazetrails/ruby-compat/include";\n` +
        `import { Audit } from "../billing/audit.js";\n` +
        `export const Audited = defineModule({\n  [included](base) {\n    base.audited({ class: Audit });\n  },\n});\n`,
      "concerned.ts":
        `${BASE}import { include } from "@blazetrails/activesupport";\n` +
        `import { Audited } from "./concerns/audited.js";\n` +
        klass("Concerned", `include(this, Audited); ${THROUGH}`),
      "unmodeled.ts": `${BASE}import { Audit } from "./plain.js";\n` + klass("Unmodeled", AUDITED),
    };
    const CPATHS: Record<string, string> = {
      User: "user",
      Robot: "robot",
      Audit: "audit",
      "Billing::Audit": "billing/audit",
      Named: "named",
      Top: "top",
      Renamed1: "renamed",
      Defaulted: "defaulted",
      Barreled: "barreled",
      Sub: "sub",
      Concerned: "concerned",
      Entry: "entry",
      Aliased: "aliased",
      Unmodeled: "unmodeled",
    };

    function writeModels(): { app: string; files: Map<string, string> } {
      const { app } = writeApp();
      write(
        path.join(app, "node_modules/own/macros.js"),
        `const CONSTANT = Symbol.for("@blazetrails/constant");
export const audited = (args, { calls, partialCalls }) => {
  const className = partialCalls[calls.indexOf(args)][0].class;
  return CONSTANT in Object(className)
    ? { associations: [{ kind: "hasMany", name: "audits", className }] }
    : {};
};
export const include = ([], { partialCalls: [[module]] }) => ({
  members: [{ name: module[CONSTANT], type: "string" }],
});\n`,
      );
      const activerecord = path.join(app, "node_modules/@blazetrails/activerecord");
      const exported = { name: "@blazetrails/activerecord", types: "dist/index.d.ts" };
      write(path.join(activerecord, "package.json"), JSON.stringify(exported));
      write(path.join(activerecord, "dist/base.d.ts"), "export declare class Base {}\n");
      write(path.join(activerecord, "dist/index.d.ts"), 'export { Base } from "./base.js";\n');
      const rows = Object.entries(CPATHS).map(
        ([cpath, file]) =>
          `    "${cpath}": typeof import("../../../app/models/${file}.js").${cpath.split("::").at(-1)};`,
      );
      const table = path.join(app, ".trails/autoload/main/constants.generated.d.ts");
      const files = new Map([
        [
          table,
          `declare module "@blazetrails/ruby-compat/object" {\n  interface ConstantTable {\n${rows.join("\n")}\n  }\n}\n\nexport {};\n`,
        ],
        ...Object.entries(SOURCES).map(
          ([file, text]) => [path.join(app, "app/models", file), text] as const,
        ),
      ]);
      for (const [file, text] of files) write(file, text);
      write(
        path.join(app, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: { module: "nodenext", noEmit: true, types: [] },
          include: ["app", ".trails/autoload/*/constants.generated.d.ts"],
        }),
      );
      return { app, files };
    }

    function inProgram(app: string) {
      const macros = registeredMacros(app);
      const { superKeys, ...collected } = collectBaseDescendants(
        path.join(app, "tsconfig.json"),
        macros,
      );
      return createArModelsPlugin({
        ...collected,
        modelKeys: new Set(superKeys.keys()),
        modelSuperKeys: superKeys,
        modelMacros: macros,
        root: app,
      });
    }

    test.each(["a program", "the editor"])("type the one the file imports, in %s", (where) => {
      const { app, files } = writeModels();
      const plugin =
        where === "the editor"
          ? appModelsPlugin(ts5, files, undefined, undefined, { root: app })
          : inProgram(app);
      const targets = (file: string): (string | undefined)[] => {
        const model = path.join(app, "app/models", file);
        const text = plugin.virtualize(model, files.get(model)!)!.ts;
        return ["audits", "owners"].map(
          (name) => new RegExp(`declare ${name}: .*AssociationProxy<(.*)>;`).exec(text)?.[1],
        );
      };
      const billing = ['import("./billing/audit.js").default', 'import("./robot.js").Robot'];
      expect(targets("top.ts")).toEqual(['import("./audit.js").Audit', 'import("./user.js").User']);
      for (const file of ["named", "renamed", "defaulted", "barreled", "concerned"])
        expect([file, ...targets(`${file}.ts`)]).toEqual([file, ...billing]);
      expect(targets("sub.ts")).toEqual([undefined, billing[1]]);
      expect(targets("aliased.ts")).toEqual(['import("./entry.js").Entry', billing[1]]);
      expect(targets("unmodeled.ts")[0]).toBeUndefined();
    });

    test.each(["a program", "the editor"])(
      "give way to the last association the model declares, which a through reads, in %s",
      (where) => {
        const { app, files } = writeModels();
        const edit = (file: string, text: string): string => {
          const model = path.join(app, "app/models", file);
          files.set(model, text);
          write(model, text);
          return model;
        };
        const audits = (className: string): string =>
          `this.hasMany("audits", { className: "${className}" });`;
        const owner = (className: string): string =>
          `this.belongsTo("owner", { className: "${className}" });`;
        edit("audit.ts", BASE + klass("Audit", owner("Robot") + owner("User")));
        edit("billing/audit.ts", BASE + klass("Audit", owner("User") + owner("Robot")));
        const targets = (first: string, last: string): (string | undefined)[] => {
          const top = edit(
            "top.ts",
            `${BASE}import { Audit } from "./audit.js";\n` +
              klass("Top", audits(first) + audits(last) + AUDITED),
          );
          const plugin =
            where === "the editor"
              ? appModelsPlugin(ts5, files, undefined, undefined, { root: app })
              : inProgram(app);
          const text = plugin.virtualize(top, files.get(top)!)!.ts;
          return ["audits", "owners"].map(
            (name) => new RegExp(`declare ${name}: .*AssociationProxy<(.*)>;`).exec(text)?.[1],
          );
        };
        expect(targets("Audit", "Billing::Audit")).toEqual([
          'import("./billing/audit.js").Audit',
          'import("./robot.js").Robot',
        ]);
        expect(targets("Billing::Audit", "Audit")).toEqual([
          'import("./audit.js").Audit',
          'import("./user.js").User',
        ]);
      },
    );

    test("type the one a barrel exports once it is changed in the editor", () => {
      const { app, files } = writeModels();
      const caches = { extends: new Map() };
      const [barrel, model] = ["barrel.ts", "barreled.ts"].map((file) =>
        path.join(app, "app/models", file),
      );
      const typed = (): string =>
        appModelsPlugin(ts5, files, undefined, caches, { root: app }).virtualize(
          model,
          files.get(model)!,
        )!.ts;
      expect(typed()).toContain('import("./billing/audit.js").default');
      files.set(barrel, `export { Audit } from "./audit.js";\n`);
      expect(typed()).toContain('import("./audit.js").Audit');
    });

    test.each([
      ["before its file is there", []],
      ["before its file exports it", ["export {};\n"]],
    ])("type a class imported %s once it is added in the editor", (_, before) => {
      const { app, files } = writeModels();
      const caches = { extends: new Map() };
      const [audit, top] = ["audit.ts", "top.ts"].map((file) => path.join(app, "app/models", file));
      const text = files.get(audit)!;
      const typed = (): string | undefined =>
        appModelsPlugin(ts5, files, undefined, caches, { root: app }).virtualize(
          top,
          files.get(top)!,
        )?.ts;
      files.delete(audit);
      for (const exported of before) files.set(audit, exported);
      expect(typed() ?? "").not.toContain("declare audits");
      files.set(audit, text);
      expect(typed()).toContain('import("./audit.js").Audit');
    });

    test("re-type in the editor only the files an edit can change", () => {
      const { app, files } = writeModels();
      const [barrel, barreled, concerned, top] = [
        "barrel.ts",
        "barreled.ts",
        "concerned.ts",
        "top.ts",
      ].map((file) => path.join(app, "app/models", file));
      const versions = new Map<string, number>();
      let edits = 0;
      const edit = (file: string, text: string): void => {
        files.set(file, text);
        versions.set(file, ++edits);
      };
      const host = {
        getScriptFileNames: () => [...files.keys()],
        getScriptVersion: (file: string) => String(versions.get(file) ?? 0),
        getProjectVersion: () => String(edits),
        getScriptSnapshot: (file: string) =>
          files.has(file) ? ts5.ScriptSnapshot.fromString(files.get(file)!) : undefined,
        readFile: (file: string) => files.get(file),
      } as unknown as ts5.LanguageServiceHost;
      init({ typescript: ts5 }).create({
        languageService: {} as ts5.LanguageService,
        languageServiceHost: host,
        project: { getCurrentDirectory: () => app },
        config: {},
      });
      const typed = (file: string): string => {
        const snapshot = host.getScriptSnapshot(file)!;
        return snapshot.getText(0, snapshot.getLength());
      };
      const before = [barreled, concerned, top].map((file) => host.getScriptVersion(file));
      edit(concerned, files.get(concerned)!.replace("  static {", "  foo() {}\n  static {"));
      expect(host.getScriptVersion(concerned)).not.toBe(before[1]);
      expect([barreled, top].map((file) => host.getScriptVersion(file))).toEqual([
        before[0],
        before[2],
      ]);
      expect(typed(barreled)).toContain('import("./billing/audit.js").default');
      edit(barrel, `export { Audit } from "./audit.js";\n`);
      expect(host.getScriptVersion(barreled)).not.toBe(before[0]);
      expect(typed(barreled)).toContain('import("./audit.js").Audit');
      const entry = path.join(app, "app/models/entry.ts");
      files.delete(path.join(app, "app/models/aliased.ts"));
      edit(barrel, `export { Entry as Audit } from "./entry.js";\n`);
      const named = host.getScriptVersion(barreled);
      expect(typed(barreled)).toContain('import("./entry.js").Entry');
      edit(barrel, `export { Item as Audit } from "./entry.js";\n`);
      edit(entry, files.get(entry)!.replace("Inner as Entry", "Inner as Item"));
      expect(host.getScriptVersion(barreled)).not.toBe(named);
      expect(typed(barreled)).toContain('import("./entry.js").Item');
      const including = path.join(app, "app/models/including.ts");
      edit(
        including,
        `${BASE}import { include } from "@blazetrails/activesupport";\nimport { Own } from "./modules.js";\n${klass("Including", "include(this, Own.Model);")}`,
      );
      const modules = path.join(app, "app/models/modules.ts");
      edit(modules, `export { First as Own } from "own";\n`);
      const first = host.getScriptVersion(including);
      expect(typed(including)).toContain('"own#First.Model"');
      edit(modules, `export { Second as Own } from "own";\n`);
      expect(host.getScriptVersion(including)).not.toBe(first);
      expect(typed(including)).toContain('"own#Second.Model"');
    });

    test.each([
      ["a macro", AUDITED, false],
      ["no macro", `this.validates("name", { inclusion: { in: Audit } });`, true],
    ])("read a file that gives an import to %s again only as needed", (_, body, isKept) => {
      const { app, files } = writeModels();
      const top = path.join(app, "app/models/top.ts");
      files.set(top, `${BASE}import { Audit } from "./audit.js";\n${klass("Top", body)}`);
      const caches: NonNullable<Parameters<typeof appModelsPlugin>[3]> = { extends: new Map() };
      const read = () => {
        appModelsPlugin(ts5, files, undefined, caches, { root: app });
        return caches.declaringClasses!.get(top);
      };
      const first = read();
      expect(first).toBeDefined();
      expect(read() === first).toBe(isKept);
    });

    test.each(["a program", "the editor"])("add nothing for a local variable, in %s", (where) => {
      const { app, files } = writeModels();
      const top = path.join(app, "app/models/top.ts");
      const typed = (body: string): string => {
        const text = `${BASE}import { Audit } from "./audit.js";\ndeclare function pick(): typeof Audit;\n${klass("Top", body)}`;
        files.set(top, text);
        write(top, text);
        const plugin =
          where === "the editor"
            ? appModelsPlugin(ts5, files, undefined, undefined, { root: app })
            : inProgram(app);
        return plugin.virtualize(top, text)?.ts ?? "";
      };
      const local = `{ const Audit = pick(); ${AUDITED} }`;
      expect(typed(`const Audit = pick(); ${AUDITED}`)).not.toContain("declare audits");
      expect(typed(AUDITED)).toContain('import("./audit.js").Audit');
      expect(typed(`${AUDITED} ${local}`)).toContain('import("./audit.js").Audit');
    });
  });

  test.each(["a program", "the editor"])("type what an include adds, in %s", (where) => {
    const { app } = writeApp();
    write(
      path.join(app, "node_modules/own/macros.js"),
      `export const include = (args, { calls, partialCalls }) => {
        const [module] = partialCalls[calls.indexOf(args)];
        const name = module[Symbol.for("@blazetrails/constant")];
        return {
          interfaces: [{ from: "own", name: "Model", included: true }],
          members: [{ name, type: "string", static: true }],
        };
      };\n`,
    );
    const activerecord = path.join(app, "node_modules/@blazetrails/activerecord");
    const exported = { name: "@blazetrails/activerecord", types: "dist/index.d.ts" };
    write(path.join(activerecord, "package.json"), JSON.stringify(exported));
    write(path.join(activerecord, "dist/base.d.ts"), "export declare class Base {}\n");
    write(path.join(activerecord, "dist/index.d.ts"), 'export { Base } from "./base.js";\n');
    const imports =
      'import { Base } from "@blazetrails/activerecord";\n' +
      'import { include } from "@blazetrails/activesupport";\n';
    const sources: Record<string, string> = {
      "namespaced.ts": model(`include(this, Own.Model);`, `${imports}import { Own } from "own";\n`),
      "renamed.ts": model(
        `include(this, Renamed);`,
        `${imports}import { Model as Renamed } from "own/model.js";\n`,
      ),
      "starred.ts": model(
        `include(this, All.Own.Model);`,
        `${imports}import * as All from "own";\n`,
      ),
      "concern.ts":
        'import { Own } from "own";\n' +
        'import { defineModule, include, included } from "@blazetrails/activesupport";\n' +
        "export const Concern = defineModule({ [included](base) { include(base, Own.Model); } });\n",
      "concerned.ts": model(
        `include(this, Concern);`,
        `${imports}import { Concern } from "./concern.js";\n`,
      ),
      "barrel.ts":
        'import { Own } from "own";\nexport { Own as Mine };\nexport const Held = Own.Model;\n' +
        'export * as Spaced from "own";\nexport default Own;\n',
      "starring.ts": 'export * from "own";\nexport const Other = { Model: {} };\n',
      "chained.ts": 'export * from "./barrel.js";\n',
      "barreled.ts": model(
        `include(this, Mine.Model);`,
        `${imports}import { Mine } from "./chained.js";\n`,
      ),
      "held.ts": model(`include(this, Held);`, `${imports}import { Held } from "./barrel.js";\n`),
      "spaced.ts": model(
        `include(this, Spaced.Own.Model);`,
        `${imports}import { Spaced } from "./barrel.js";\n`,
      ),
      "defaulted.ts": model(
        `include(this, Ours.Model);`,
        `${imports}import Ours from "./barrel.js";\n`,
      ),
      "through-star.ts": model(
        `include(this, Own.Model);`,
        `${imports}import { Own } from "./starring.js";\n`,
      ),
      "replaced.ts": model(
        `include(this, Other.Model);`,
        `${imports}import { Other } from "./starring.js";\n`,
      ),
      "itself.ts": model(`include(this, Model);`, `${imports}const Model = Model;\n`),
      "growing.ts": model(`include(this, Own);`, `${imports}const Own = Own.Model;\n`),
      "circular.ts": model(
        `include(this, First);`,
        `${imports}const First = Second;\nconst Second = First;\n`,
      ),
      "one.ts": 'import { Two } from "./two.js";\nexport const One = Two.Model;\n',
      "two.ts": 'import { One } from "./one.js";\nexport const Two = One.Model;\n',
      "between.ts": model(`include(this, One);`, `${imports}import { One } from "./one.js";\n`),
      "default-one.ts": 'import Two from "./default-two.js";\nexport default Two.Model;\n',
      "default-two.ts": 'import One from "./default-one.js";\nexport default One.Model;\n',
      "default-self.ts": 'import Self from "./default-self.js";\nexport default Self.Model;\n',
      "between-defaults.ts": model(
        `include(this, One);`,
        `${imports}import One from "./default-one.js";\n`,
      ),
      "own-default.ts": model(
        `include(this, Self);`,
        `${imports}import Self from "./default-self.js";\n`,
      ),
      "destructured.ts": model(
        `include(this, Model);`,
        `${imports}import { Own } from "own";\nconst { Model } = Own;\n`,
      ),
      "nested.ts": model(
        `include(this, Inner);`,
        `${imports}import * as All from "own";\nconst { Own: { Model: Inner } } = All;\n`,
      ),
      "rest.ts": model(
        `include(this, others.Model);`,
        `${imports}import { Own } from "own";\nconst { Model, ...others } = Own;\n`,
      ),
      "outside.ts":
        model("", `${imports}import { Own } from "own";\n`) + "include(Post, Own.Model);\n",
      "shadowed.ts": model(
        `const Own = { Model: {} }; include(this, Own.Model);`,
        `${imports}import { Own } from "own";\n`,
      ),
      "written.ts": model(
        `include(this, Own.Model);`,
        `${imports}import { Own, type Model } from "own";\nexport interface Post extends Included<Model> {}\n`,
      ),
    };
    const files = new Map(
      Object.entries(sources).map(([file, text]) => [path.join(app, "app/models", file), text]),
    );
    for (const [file, text] of files) write(file, text);
    write(
      path.join(app, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "nodenext", noEmit: true, types: [] },
        include: ["app"],
      }),
    );
    const macros = registeredMacros(app);
    const inProgram = () => {
      const collected = collectBaseDescendants(path.join(app, "tsconfig.json"), macros);
      const modelKeys = new Set(collected.superKeys.keys());
      return createArModelsPlugin({ ...collected, modelKeys, modelMacros: macros, root: app });
    };
    const plugin =
      where === "the editor"
        ? appModelsPlugin(ts5, files, undefined, undefined, { root: app })
        : inProgram();
    const typed = (file: string): string => {
      const from = path.join(app, "app/models", file);
      return plugin.virtualize(from, files.get(from)!)?.ts ?? "";
    };
    const added = (file: string): string[] =>
      [...typed(file).matchAll(/declare static "(own.*)": string;/g)].map(([, name]) => name);
    expect(added("namespaced.ts")).toEqual(["own#Own.Model"]);
    expect(added("renamed.ts")).toEqual(["own/model.js#Model"]);
    expect(added("starred.ts")).toEqual(["own#Own.Model"]);
    expect(added("concerned.ts")).toEqual(["own#Own.Model"]);
    expect(added("outside.ts")).toEqual(["own#Own.Model"]);
    for (const file of [
      "barreled.ts",
      "held.ts",
      "defaulted.ts",
      "through-star.ts",
      "spaced.ts",
      "destructured.ts",
      "nested.ts",
    ])
      expect(added(file), file).toEqual(["own#Own.Model"]);
    for (const file of [
      "replaced.ts",
      "itself.ts",
      "growing.ts",
      "circular.ts",
      "between.ts",
      "between-defaults.ts",
      "own-default.ts",
      "rest.ts",
    ])
      expect(added(file), file).toEqual([]);
    expect(added("shadowed.ts")).toEqual([]);
    const heritage = 'Omit<import("@blazetrails/activesupport").Included<__TrailsModel>, ';
    expect(typed("namespaced.ts")).toContain(`interface Post extends ${heritage}`);
    expect(typed("written.ts")).not.toContain("__TrailsModel>");
  });

  test("type a model in the editor", () => {
    const { app } = writeApp();
    const file = path.join(app, "app/models/post.ts");
    const text = model(
      `this.hasOwn("title"); this.hasUnlisted("body");`,
      'import { Base } from "@blazetrails/activerecord";\n',
    );
    const plugin = appModelsPlugin(ts5, new Map([[file, text]]), undefined, undefined, {
      root: app,
    });
    const virtualized = plugin.virtualize(file, text)!.ts;
    expect(virtualized).toContain("declare title: string;");
    expect(virtualized).not.toContain("declare body");
  });
});
