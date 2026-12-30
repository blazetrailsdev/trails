import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Worker } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lockfileKeys, resolutionShape } from "@blazetrails/parity/shared-cache";
import {
  ambientKey,
  declarationHashes,
  loadingCache,
} from "../../lib/api-compare/consulted-declarations.js";
import {
  currentInputs,
  entryInputs,
  extractPackage,
  loadedProgram,
  packageProgram,
  programLoader,
  type ConfigRoot,
  type EntryInputs,
} from "../../lib/api-compare/extract-ts-api.js";
import { TRAILS_CONVENTIONS } from "../../lib/conventions.js";

const FILES = {
  "packages/app/tsconfig.json": '{ "compilerOptions": { "lib": ["es5"], "types": [] } }',
  "packages/app/lib/app.ts": [
    'import { makeHandler, Target } from "../../dep/dist/index.js";',
    "export const run = makeHandler();",
    "export class App {",
    "  handle(target: Target = new Target()) { return target; }",
    "}",
  ].join("\n"),
  "packages/dep/dist/index.d.ts": [
    'export { makeHandler } from "./handler.js";',
    'export { Unused } from "./unused.js";',
    'export { Target } from "./target.js";',
    'export { Bystander } from "./bystander.js";',
    'import "./augment.js";',
    'import "./barrel.js";',
  ].join("\n"),
  "packages/dep/dist/handler.d.ts": "export declare function makeHandler(): () => void;",
  "packages/dep/dist/unused.d.ts": "export declare class Unused { size(): number; }",
  "packages/dep/dist/target.d.ts": "export declare class Target { own(): void; }",
  "packages/dep/dist/barrel.d.ts": 'export * from "./starred.js";',
  "packages/dep/dist/starred.d.ts": "export declare class Starred { own(): void; }",
  "packages/dep/dist/bystander.d.ts": "export declare class Bystander { own(): void; }",
  "packages/dep/dist/augment.d.ts": [
    'declare module "./target.js" { interface Target { mixed(): void; } }',
    'declare module "./bystander.js" { interface Bystander { late(): void; } }',
    'declare module "./barrel.js" { interface Starred { later(): void; } }',
    "export {};",
  ].join("\n"),
};

const OWN = new Set(["packages/app/lib/app.ts"]);

describe("a cached extraction and its sibling declarations", () => {
  let root: string;
  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "consulted-")));
    for (const [rel, text] of Object.entries(FILES)) write(rel, text);
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  function write(rel: string, text: string): void {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }

  const dep = (file: string) => `packages/dep/dist/${file}.d.ts`;

  const srcDir = () => path.join(root, "packages/app/lib");
  const config = () =>
    ({
      root,
      packages: [{ name: "app", tsRoot: "packages/app/lib" }],
      conventions: TRAILS_CONVENTIONS,
    }) as unknown as ConfigRoot;
  const extract = () => extractPackage("app", srcDir(), undefined, config());

  async function cache() {
    const output = extract();
    const shape = await resolutionShape(path.join(root, "packages"));
    const lockfile = await lockfileKeys(root);
    const hashes = declarationHashes();
    const recorded = await entryInputs(output, root, "app", OWN, shape, lockfile, hashes);
    return { package: output.package, ...recorded };
  }

  let loads = 0;
  async function current(entry: EntryInputs): Promise<EntryInputs | null> {
    const shape = await resolutionShape(path.join(root, "packages"));
    const lockfile = await lockfileKeys(root);
    loads = 0;
    return currentInputs(
      entry,
      root,
      "app",
      OWN,
      shape,
      lockfile,
      declarationHashes(),
      async () => {
        loads++;
        const options = { config: config(), loading: loadingCache() };
        return loadedProgram(packageProgram("app", srcDir(), options).program, root);
      },
    );
  }
  const served = async (entry: EntryInputs) => (await current(entry)) !== null;

  it("records the declarations the checker resolved apart from those it only loaded", async () => {
    const entry = await cache();
    expect(Object.keys(entry.inputs)).toEqual([dep("handler"), dep("index"), dep("target")]);
    expect(Object.keys(entry.loaded)).toEqual(
      ["augment", "barrel", "bystander", "starred", "unused"].map(dep),
    );
  });

  it("extracts again after an edit to a consulted declaration that changes the package", async () => {
    const entry = await cache();
    write(dep("handler"), "export declare function makeHandler(): number;");
    expect(await served(entry)).toBe(false);
    expect(extract().package).not.toEqual(entry.package);
  });

  it("extracts again after a sibling moves a declaration the package reads", async () => {
    const entry = await cache();
    fs.rmSync(path.join(root, dep("target")));
    write(dep("moved/target"), "export declare class Target { own(): void; }");
    write(
      dep("index"),
      FILES["packages/dep/dist/index.d.ts"].replace("./target.js", "./moved/target.js"),
    );
    expect(await served(entry)).toBe(false);
  });

  it.each([
    ["an unused class", "unused", "export declare class Unused { size(): string; }"],
    ["an augmented class nothing reads", "bystander", "export declare class Bystander {}"],
  ])("serves the entry after an edit to %s", async (_what, file, text) => {
    const entry = await cache();
    write(dep(file), text);
    expect(await served(entry)).toBe(true);
    expect(extract().package).toEqual(entry.package);
  });

  it("loads no program when a module no block names exports something new", async () => {
    const entry = await cache();
    write(
      dep("unused"),
      `${FILES["packages/dep/dist/unused.d.ts"]}\nexport declare const late: 1;`,
    );
    expect((await current(entry))!.inputs).toEqual(entry.inputs);
    expect(loads).toBe(0);
    expect(extract().package).toEqual(entry.package);
  });

  it("loads the program when a module a block names exports something new", async () => {
    const entry = await cache();
    write(
      dep("bystander"),
      `${FILES["packages/dep/dist/bystander.d.ts"]}\nexport declare const late: 1;`,
    );
    expect(await current(entry)).toBeNull();
    expect(loads).toBe(1);
  });

  it.each(["export * as late from", "export type * as late from"])(
    "extracts again when a declaration nothing reads gains %s a file that declares a global",
    async (clause) => {
      write(dep("global"), "declare global { interface Array<T> { extra(): T; } }\nexport {};");
      const entry = await cache();
      write(dep("unused"), `${FILES["packages/dep/dist/unused.d.ts"]}\n${clause} "./global.js";`);
      expect(await served(entry)).toBe(false);
    },
  );

  it.each([
    ["declares a global", "declare global { interface Array<T> { extra(): T; } }"],
    ["augments a module", 'declare module "./target.js" { interface Target { late(): void; } }'],
    ["imports an ambient file", 'import "./script.js";'],
    ["exports a UMD global", "export as namespace Late;"],
  ])("extracts again when a declaration nothing reads now %s", async (_what, added) => {
    write(dep("script"), "declare const lateGlobal: number;");
    const entry = await cache();
    write(dep("unused"), `${FILES["packages/dep/dist/unused.d.ts"]}\n${added}`);
    expect(await served(entry)).toBe(false);
  });

  it.each([
    ["adds an import of a module", "bystander", "handler"],
    ["reaches a file nothing loaded", "unused", "plain"],
  ] as const)(
    "serves the entry when a declaration nothing reads %s",
    async (_what, file, target) => {
      write(dep("plain"), "export declare const plain: number;");
      const entry = await cache();
      write(dep(file), `import "./${target}.js";\n${FILES[`packages/dep/dist/${file}.d.ts`]}`);
      const refreshed = await current(entry);
      expect(loads).toBe(1);
      expect(Object.keys(refreshed!.loaded)).toContain(dep(file));
      expect(refreshed!.inputs).toEqual(entry.inputs);
      expect(await served(refreshed!)).toBe(true);
      expect(loads).toBe(0);
      expect(extract().package).toEqual(entry.package);
    },
  );

  it("extracts again when an ambient file nothing resolves changes", async () => {
    const entry = await cache();
    write(dep("augment"), FILES["packages/dep/dist/augment.d.ts"].replace("mixed", "renamed"));
    expect(await served(entry)).toBe(false);
  });

  describe("a module whose block names its own declaration", () => {
    const ENTRY = [
      'import { Starred } from "./starred.js";',
      'declare module "./target.js" { interface Target { mixed: typeof Own; } }',
      "declare global { interface Reached extends Base { own: typeof Own; } }",
      "export declare const Own: { starred: Starred; run(): void };",
      "export interface Base { based(): void; }",
    ].join("\n");
    const RETYPED = ENTRY.replace("run(): void", "run: number");
    const REBASED = ENTRY.replace("based()", "rebased()");

    beforeEach(() => write(dep("augment"), ENTRY));

    const app = (body: string) =>
      write("packages/app/lib/app.ts", `import "../../dep/dist/index.js";\n${body}`);

    it.each([
      ["gains an export", `${ENTRY}\nexport declare const Late: number;`],
      ["gains an import", `import { Unused } from "./unused.js";\n${ENTRY}`],
      ["retypes the declaration", RETYPED],
      ["renames a member of the block's base", REBASED],
    ])("serves the entry when nothing read the declaration and it %s", async (_what, after) => {
      const entry = await cache();
      expect(Object.keys(entry.loaded)).toContain(dep("augment"));
      write(dep("augment"), after);
      expect(await served(entry)).toBe(true);
      expect(extract().package).toEqual(entry.package);
    });

    it.each([
      ["reads its type", "export const run = (null! as Reached).own.run;", RETYPED],
      ["inherits from it", "export interface App extends Reached {}", REBASED],
    ])("extracts again when the package %s and it changes", async (_what, body, after) => {
      app(body);
      const entry = await cache();
      expect(Object.keys(entry.inputs)).toContain(dep("augment"));
      write(dep("augment"), after);
      expect(await served(entry)).toBe(false);
      expect(extract().package).not.toEqual(entry.package);
    });

    it("extracts again when the package reads an import the block names and it is repointed", async () => {
      write(dep("before"), "export declare const imported: () => void;");
      write(dep("after"), "export declare const imported: number;");
      const importing = (file: string) =>
        [
          `import { imported } from "./${file}.js";`,
          'declare module "./target.js" { interface Target { mixed: typeof imported; } }',
          "export {};",
        ].join("\n");
      write(dep("augment"), importing("before"));
      write(
        "packages/app/lib/app.ts",
        'import { Target } from "../../dep/dist/index.js";\nexport const run = new Target().mixed;',
      );
      const entry = await cache();
      expect(Object.keys(entry.inputs)).toContain(dep("augment"));
      write(dep("augment"), importing("after"));
      expect(await served(entry)).toBe(false);
      expect(extract().package).not.toEqual(entry.package);
    });

    it("extracts again when the block's text changes", async () => {
      const entry = await cache();
      write(dep("augment"), ENTRY.replace("mixed:", "renamed:"));
      expect(await served(entry)).toBe(false);
    });

    it("extracts again when the module becomes a script of the same blocks", async () => {
      const block = "declare global { interface Reached { own: number; } }";
      write(dep("augment"), `${block}export {};`);
      const entry = await cache();
      write(dep("augment"), block);
      expect(await served(entry)).toBe(false);
    });
  });

  it("extracts again when the ambient files load in another order", async () => {
    write(dep("first"), "interface Merged { call(): number; }");
    write(dep("second"), "interface Merged { call(): string; }");
    write(dep("unused"), 'import "./first.js";\nimport "./second.js";\nexport {};');
    const entry = await cache();
    write(dep("unused"), 'import "./second.js";\nimport "./first.js";\nexport {};');
    expect(await served(entry)).toBe(false);
  });

  const APP_EXTENDS =
    'import { Target } from "../../dep/dist/index.js";\nexport interface App extends Target {}';
  const REEXPORT = 'export { Target as Bystander } from "./target.js";';

  it.each([
    ["with a new import", "bystander", FILES["packages/dep/dist/bystander.d.ts"], REEXPORT],
    [
      "with the same imports",
      "bystander",
      `import { Target } from "./target.js";\nexport declare class Bystander { own(t: Target): void; }`,
      `import { Target } from "./target.js";\nexport { Target as Bystander };`,
    ],
    [
      "by dropping its own class for a star export's",
      "bystander",
      `export * from "./renamed.js";\nexport declare class Bystander {}`,
      'export * from "./renamed.js";',
    ],
    [
      "through a file its star export reaches",
      "starred",
      `import "./target.js";\n${FILES["packages/dep/dist/starred.d.ts"]}`,
      'export { Target as Starred } from "./target.js";',
    ],
  ])(
    "extracts again when an augmented module re-exports a consulted class %s",
    async (_what, file, before, after) => {
      write("packages/app/lib/app.ts", APP_EXTENDS);
      write(dep("renamed"), REEXPORT);
      write(dep(file), before);
      const entry = await cache();
      expect(Object.keys(entry.loaded)).toContain(dep(file));
      write(dep(file), after);
      expect(await served(entry)).toBe(false);
      expect(extract().package).not.toEqual(entry.package);
    },
  );

  it("consults what an augmented module's star exports reached once the module is read", async () => {
    write(
      dep("index"),
      `${FILES["packages/dep/dist/index.d.ts"]}\nexport { Starred } from "./barrel.js";`,
    );
    write(
      "packages/app/lib/app.ts",
      'import { Starred } from "../../dep/dist/index.js";\nexport class App extends Starred {}',
    );
    const entry = await cache();
    expect(Object.keys(entry.inputs)).toEqual([dep("barrel"), dep("index"), dep("starred")]);
  });

  it("misses when a declaration it loaded is gone", async () => {
    const entry = await cache();
    fs.rmSync(path.join(root, dep("unused")));
    expect(await served(entry)).toBe(false);
  });

  const LATE = "packages/dep/dist/late.d.ts";

  it("serves the entry after a declaration file no import resolves to is added, then removed", async () => {
    const entry = await cache();
    write(LATE, "export declare class Late {}");
    const added = await current(entry);
    expect(loads).toBe(1);
    expect(added!.resolved).toBe(entry.resolved);
    expect(await served(added!)).toBe(true);
    expect(loads).toBe(0);
    expect(extract().package).toEqual(entry.package);
    fs.rmSync(path.join(root, LATE));
    expect(await served(added!)).toBe(true);
    expect(extract().package).toEqual(entry.package);
  });

  it("serves the entry when only a declaration nothing reads imports the added file", async () => {
    write(dep("unused"), `import "./late.js";\n${FILES["packages/dep/dist/unused.d.ts"]}`);
    const entry = await cache();
    write(LATE, "export declare class Late {}");
    const added = await current(entry);
    expect(Object.keys(added!.loaded)).toContain(LATE);
    expect(extract().package).toEqual(entry.package);
  });

  it.each([
    ["is added where the import resolved to nothing", "late", null, "late"],
    ["shadows the file the import resolved to", "late/index", "late/index", "late"],
    ["is removed", "late", "late", null],
  ])("extracts again when a file an import reads %s", async (_what, target, before, after) => {
    const bundler = '"module": "esnext", "moduleResolution": "bundler"';
    write(
      "packages/app/tsconfig.json",
      `{ "compilerOptions": { "lib": ["es5"], "types": [], ${bundler} } }`,
    );
    write(
      "packages/app/lib/app.ts",
      'import { Late } from "../../dep/dist/late";\nexport interface App extends Late {}',
    );
    write("packages/app/package.json", '{ "name": "app", "dependencies": { "dep": "*" } }');
    write("packages/dep/package.json", '{ "name": "dep" }');
    if (before !== null) write(dep(before), "export interface Late { before(): void; }");
    const entry = await cache();
    if (after === null) fs.rmSync(path.join(root, dep(target)));
    else write(dep(after), "export interface Late { after(): void; }");
    expect(await served(entry)).toBe(false);
    expect(extract().package).not.toEqual(entry.package);
  });

  it("extracts again when an ambient file's import resolves to an added file", async () => {
    write(
      dep("augment"),
      'declare global { interface Array<T> { late: import("./late.js").Late; } }\nexport {};',
    );
    const entry = await cache();
    write(LATE, "export declare class Late {}");
    expect(await served(entry)).toBe(false);
  });
});

describe("ambientKey", () => {
  const key = (text: string) => ambientKey("/x.d.ts", text);

  it("ignores the types of a module's own declarations", () => {
    expect(key("export declare const a: number;")).toBe(key("export declare const a: string;"));
  });

  it("ignores what a module exports", () => {
    const before = "export declare const a: number;";
    expect(key(before)).toBe(key(`${before}\nexport declare const b: number;`));
  });

  it.each(["export * as ns from", "export type * as ns from", "export * from", "import"])(
    "covers the specifier and resolution mode of %s",
    (clause) => {
      const before = key(`${clause} "./a.js";`);
      expect(key(`${clause} "./b.js";`)).not.toBe(before);
      expect(key(`${clause} "./a.js" with { "resolution-mode": "require" };`)).not.toBe(before);
    },
  );

  it("covers the whole text of a script", () => {
    expect(key("declare const a: number;")).not.toBe(key("declare const a: string;"));
  });

  it("covers a module's blocks and not the types of what they name", () => {
    const module = (block: string, own: string) =>
      key(`declare global { ${block} }\nexport declare const own: ${own};`);
    const block = "var a: typeof own;";
    expect(module(block, "number")).toBe(module(block, "string"));
    expect(module(block, "number")).not.toBe(module("var b: typeof own;", "number"));
  });

  it("covers the whole text of a module that exports a UMD global", () => {
    const module = (own: string) =>
      key(`export as namespace Late;\nexport declare const own: ${own};`);
    expect(module("number")).not.toBe(module("string"));
  });

  it("covers inline import types", () => {
    expect(key('export declare const a: import("./a.js").A;')).not.toBe(
      key('export declare const a: import("./b.js").A;'),
    );
  });
});

describe("programLoader", () => {
  it.each(["error", "exit"])("loads on a new worker after one ends with %s", async (event) => {
    const program = { inputs: [], augmented: [], ambience: "", resolutions: {} };
    let started = 0;
    const loader = programLoader(() => {
      const fails = started++ === 0;
      const worker = Object.assign(new EventEmitter(), {
        postMessage: () =>
          queueMicrotask(() => worker.emit(fails ? event : "message", fails ? 1 : program)),
        terminate: () => Promise.resolve(0),
      });
      return worker as unknown as Worker;
    }, 1);
    const input = { package: "app", srcDir: "/app" };
    const first = loader.load(input);
    const second = loader.load(input);
    await expect(first).rejects.toBeDefined();
    await expect(second).resolves.toBe(program);
    expect(started).toBe(2);
    await loader.close();
  });
});
