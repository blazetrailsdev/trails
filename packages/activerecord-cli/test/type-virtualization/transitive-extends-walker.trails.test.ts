import { resolveAutoImports } from "../../lib/type-virtualization/auto-import.js";
import ts5 from "typescript-5";
import { describe, expect, test } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  classKey,
  collectBaseDescendants,
} from "../../lib/type-virtualization/transitive-extends-walker.js";
import {
  createArSolutionBuilder,
  createArTrailsProgram,
} from "../../lib/tsc-wrapper/ar-program.js";
import { createArModelsPlugin } from "../../lib/tsc-wrapper/ar-models-plugin.js";
import { appModelsPlugin } from "../../lib/ts-plugin.js";

describe("collectBaseDescendants", () => {
  test("skips ActiveJob's Base and records superclasses of models", () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    };
    write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { module: "nodenext", noEmit: true }, include: ["*.ts"] }),
    );
    write(
      "node_modules/@blazetrails/activejob/package.json",
      JSON.stringify({ name: "@blazetrails/activejob", types: "index.d.ts" }),
    );
    write("node_modules/@blazetrails/activejob/index.d.ts", "export declare class Base {}\n");
    write(
      "job.ts",
      `import { Base } from "@blazetrails/activejob";\nexport class ApplicationJob extends Base {}\nexport class SyncJob extends ApplicationJob {}\n`,
    );
    write(
      "node_modules/@blazetrails/activerecord/package.json",
      JSON.stringify({ name: "@blazetrails/activerecord", types: "dist/index.d.ts" }),
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/base.d.ts",
      "export declare class Base {}\n",
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/index.d.ts",
      'export { Base } from "./base.js";\n',
    );
    write(
      "model.ts",
      `import { Base } from "@blazetrails/activerecord";\nexport class Record extends Base {}\nexport class Post extends Record {}\n`,
    );
    write("plain.ts", `class Base {}\nexport class Plain extends Base {}\n`);
    const { superKeys } = collectBaseDescendants(path.join(dir, "tsconfig.json"));
    const job = path.join(dir, "job.ts");
    expect(superKeys.has(classKey(job, "ApplicationJob"))).toBe(false);
    expect(superKeys.has(classKey(job, "SyncJob"))).toBe(false);
    expect(superKeys.has(classKey(path.join(dir, "plain.ts"), "Plain"))).toBe(false);
    const model = path.join(dir, "model.ts");
    expect(superKeys.get(classKey(model, "Post"))).toBe(classKey(model, "Record"));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("keys same-named intermediates by file, so each keeps its own parent", () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    };
    write(
      "node_modules/@blazetrails/activerecord/package.json",
      JSON.stringify({ name: "@blazetrails/activerecord", types: "dist/index.d.ts" }),
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/base.d.ts",
      "export declare class Base {}\n",
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/index.d.ts",
      'export { Base } from "./base.js";\n',
    );
    write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { module: "nodenext", noEmit: true }, include: ["*.ts"] }),
    );
    write(
      "base.ts",
      `import { Base } from "@blazetrails/activerecord";\nexport class Hub extends Base {}\nexport class Stats extends Base {}\n`,
    );
    write(
      "a.ts",
      `import { Hub } from "./base.js";\nexport class Record extends Hub {}\nexport class A extends Record {}\n`,
    );
    write(
      "default.ts",
      `import { Hub } from "./base.js";\nexport default class Post extends Hub {}\n`,
    );
    write(
      "separate.ts",
      `import { Hub } from "./base.js";\nclass Tag extends Hub {}\nexport default Tag;\n`,
    );
    write(
      "b.ts",
      `import { Stats } from "./base.js";\nexport class Record extends Stats {}\nexport class B extends Record {}\n`,
    );
    const { superKeys, modelRegistry, defaultModels } = collectBaseDescendants(
      path.join(dir, "tsconfig.json"),
    );
    const file = (f: string) => path.join(dir, f);
    expect(modelRegistry.has(classKey(file("default.ts"), "Post"))).toBe(true);
    expect([...defaultModels].sort()).toEqual([
      classKey(file("default.ts"), "Post"),
      classKey(file("separate.ts"), "Tag"),
    ]);
    const source =
      'export class C extends Hub {\n  static {\n    this.belongsTo("post");\n    this.hasMany("tags");\n  }\n}\n';
    expect(
      resolveAutoImports(
        source,
        file("c.ts"),
        modelRegistry,
        { isModelClass: () => true },
        defaultModels,
      ),
    ).toEqual(['import type Post from "./default.js";', 'import type Tag from "./separate.js";']);
    expect(superKeys.get(classKey(file("a.ts"), "Record"))).toBe(classKey(file("base.ts"), "Hub"));
    expect(superKeys.get(classKey(file("default.ts"), "Post"))).toBe(
      classKey(file("base.ts"), "Hub"),
    );
    expect(superKeys.get(classKey(file("b.ts"), "Record"))).toBe(
      classKey(file("base.ts"), "Stats"),
    );
    expect(superKeys.get(classKey(file("b.ts"), "B"))).toBe(classKey(file("b.ts"), "Record"));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("resolves same-named models and an imported parent's skip list per file", () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const files = new Map<string, string>();
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
      if (/^(app|test)\//.test(file)) files.set(path.join(dir, file), text);
    };
    write(
      "node_modules/@blazetrails/activerecord/package.json",
      JSON.stringify({ name: "@blazetrails/activerecord", types: "dist/index.d.ts" }),
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/base.d.ts",
      "export declare class Base {\n  static skipTimeZoneConversionForAttributes: string[];\n}\n",
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/index.d.ts",
      'export { Base } from "./base.js";\n',
    );
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { module: "nodenext", noEmit: true },
        include: ["app", "test"],
      }),
    );
    write(
      "app/models/application-record.ts",
      'import { Base } from "@blazetrails/activerecord";\nexport class ApplicationRecord extends Base {\n  static skipTimeZoneConversionForAttributes = ["published_at"];\n}\n',
    );
    const post = (up: string) =>
      `import { ApplicationRecord } from "${up}application-record.js";\nexport class Post extends ApplicationRecord {\n  static {\n    this.belongsTo("author");\n    this.skipTimeZoneConversionForAttributes = [...ApplicationRecord.skipTimeZoneConversionForAttributes, "updated_at"];\n  }\n}\n`;
    const author = (up: string) =>
      `import { ApplicationRecord } from "${up}application-record.js";\nexport class Author extends ApplicationRecord {}\n`;
    write("app/models/post.ts", post("./"));
    write("app/models/author.ts", author("./"));
    write("app/models/admin/post.ts", post("../"));
    write("app/models/admin/author.ts", author("../"));
    write("test/models/a.test.ts", author("../../app/models/").replace("export class", "class"));
    write("test/models/b.test.ts", post("../../app/models/"));

    const column = { type: "datetime", null: false };
    const schemaColumnsByTable = {
      posts: { created_at: column, published_at: column, updated_at: column },
      authors: { published_at: column },
    };
    const { superKeys, ...collected } = collectBaseDescendants(path.join(dir, "tsconfig.json"));
    const tsc = createArModelsPlugin({
      modelKeys: new Set(superKeys.keys()),
      ...collected,
      modelSuperKeys: superKeys,
      schemaColumnsByTable,
      timeZoneAwareAttributes: true,
    });
    const editor = appModelsPlugin(
      ts5,
      files,
      {
        path: "/schema.ts",
        text: 'export default async function (ctx) {\n  await ctx.createTable("posts", {}, (t) => {\n    t.datetime("created_at", { null: false });\n    t.datetime("published_at", { null: false });\n    t.datetime("updated_at", { null: false });\n  });\n  await ctx.createTable("authors", {}, (t) => {\n    t.datetime("published_at", { null: false });\n  });\n}\n',
      },
      undefined,
      { timeZoneAwareAttributes: true },
    );
    const time = 'import("@blazetrails/date").Time;';
    for (const plugin of [tsc, editor]) {
      const virtualize = (file: string) => {
        const name = path.join(dir, file);
        return plugin.virtualize(name, files.get(name)!)!.ts;
      };
      for (const file of ["app/models/post.ts", "app/models/admin/post.ts"]) {
        const text = virtualize(file);
        expect(text).toContain('import type { Author } from "./author.js";');
        expect(text).toContain(
          'get created_at(): import("@blazetrails/activesupport").TimeWithZone;',
        );
        expect(text).toContain(`get published_at(): ${time}`);
        expect(text).toContain(`get updated_at(): ${time}`);
      }
      expect(virtualize("test/models/b.test.ts")).toContain(
        'import type { Author } from "../../app/models/author.js";',
      );
      expect(virtualize("app/models/author.ts")).toContain(`get published_at(): ${time}`);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("types a column as either time when a package's declaration hides the parent's list", () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    };
    const stub = (name: string, file: string, text: string) => {
      write(
        `node_modules/${name}/package.json`,
        JSON.stringify({ name, types: "dist/index.d.ts" }),
      );
      write(`node_modules/${name}/dist/${file}`, text);
    };
    const list = "skipTimeZoneConversionForAttributes";
    stub(
      "@blazetrails/activerecord",
      "base.d.ts",
      `export declare class Base {\n  static ${list}: string[];\n}\n`,
    );
    stub("@blazetrails/activerecord", "index.d.ts", 'export { Base } from "./base.js";\n');
    stub(
      "engine",
      "index.d.ts",
      `import { Base } from "@blazetrails/activerecord";\nexport declare class EngineRecord extends Base {\n  static ${list}: string[];\n}\n`,
    );
    write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { module: "nodenext", noEmit: true }, include: ["app"] }),
    );
    const source =
      'import { EngineRecord } from "engine";\nexport class Post extends EngineRecord {}\n';
    write("app/post.ts", source);
    const { superKeys, ...collected } = collectBaseDescendants(path.join(dir, "tsconfig.json"));
    const plugin = createArModelsPlugin({
      modelKeys: new Set(superKeys.keys()),
      ...collected,
      modelSuperKeys: superKeys,
      schemaColumnsByTable: { posts: { published_at: { type: "datetime", null: false } } },
      timeZoneAwareAttributes: true,
    });
    expect(plugin.virtualize(path.join(dir, "app/post.ts"), source)!.ts).toContain(
      'get published_at(): import("@blazetrails/activesupport").TimeWithZone | import("@blazetrails/date").Time;',
    );
    fs.rmSync(dir, { recursive: true, force: true });
  });

  describe("across an app's files", () => {
    const list = "skipTimeZoneConversionForAttributes";
    const TWZ = 'import("@blazetrails/activesupport").TimeWithZone';
    const TIME = 'import("@blazetrails/date").Time';
    const record = (body = "") =>
      `import { Base } from "@blazetrails/activerecord";\nexport class ApplicationRecord extends Base {${body}}\n`;
    const model = (name: string, body = "") =>
      `import { ApplicationRecord } from "./application-record.js";\nexport class ${name} extends ApplicationRecord {${body}}\n`;

    function readers(app: Record<string, string>, model: string, pattern: RegExp) {
      const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
      const files = new Map(
        Object.entries(app).map(([file, text]) => [path.join(dir, file), text] as const),
      );
      const pkg = "node_modules/@blazetrails/activerecord";
      const written = {
        ...app,
        [`${pkg}/package.json`]: '{ "types": "dist/index.d.ts" }',
        [`${pkg}/dist/base.d.ts`]: `export declare class Base { static ${list}: string[]; }\n`,
        [`${pkg}/dist/index.d.ts`]: 'export { Base } from "./base.js";\n',
        "tsconfig.json":
          '{ "compilerOptions": { "module": "nodenext", "noEmit": true, "paths": { "@app/*": ["./config/*"] } }, "include": ["app", "config"] }',
      };
      for (const [file, text] of Object.entries(written)) {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
        fs.writeFileSync(path.join(dir, file), text);
      }
      const { superKeys, ...collected } = collectBaseDescendants(path.join(dir, "tsconfig.json"));
      const column = { type: "datetime", null: false };
      const tsc = createArModelsPlugin({
        modelKeys: new Set(superKeys.keys()),
        ...collected,
        modelSuperKeys: superKeys,
        schemaColumnsByTable: { posts: { sent_at: column }, users: { sent_at: column } },
        timeZoneAwareAttributes: true,
        root: dir,
      });
      const table = (name: string) =>
        `  await ctx.createTable("${name}", {}, (t) => {\n    t.datetime("sent_at", { null: false });\n  });\n`;
      const editor = appModelsPlugin(
        ts5,
        files,
        {
          path: "/schema.ts",
          text: `export default async function (ctx) {\n${table("posts")}${table("users")}}\n`,
        },
        undefined,
        {
          timeZoneAwareAttributes: true,
          root: dir,
          paths: { "@app/*": [`${dir}/config/*`] },
          manifests: app["package.json"]
            ? { [path.join(dir, "package.json")]: app["package.json"] }
            : {},
        },
      );
      const name = path.join(dir, `app/models/${model}.ts`);
      fs.rmSync(dir, { recursive: true, force: true });
      return [tsc, editor].map(
        (plugin) => pattern.exec(plugin.virtualize(name, files.get(name)!)?.ts ?? "")?.[1],
      );
    }
    const USERS = /declare (users): /;
    const either = Array(2).fill(`${TWZ} | ${TIME}`);
    const SENT_AT = /get sent_at\(\): (.*);/;

    test.each([
      ["an assignment", "Post", `Post.${list} = ["sent_at"];`],
      ["an assignment to the parent", "ApplicationRecord", `ApplicationRecord.${list} = [];`],
      ["an in-place change", "Post", `Post.${list}.push("sent_at");`],
      ["an Object.assign", "Post", `Object.assign(Post, { ${list}: ["sent_at"] });`],
      ["a variable", "Post", `const held = Post.${list};\nheld.push("sent_at");`],
      ["a write in a function", "Post", `export function f() { Post.${list} = []; }`],
    ])("types a column as either time after %s in another file", (_, name, write) => {
      const file = name === "Post" ? "post" : "application-record";
      const app = {
        "app/models/application-record.ts": record(),
        "app/models/post.ts": model(
          "Post",
          `\n  static ${list} = [];\n`.repeat(+(name === "Post")),
        ),
        "app/models/user.ts": model("User"),
        "config/initializers/time.ts": `import { ${name} } from "../../app/models/${file}.js";\n${write}\n`,
      };
      expect(readers(app, "post", SENT_AT)).toEqual(Array(2).fill(`${TWZ} | ${TIME}`));
      expect(readers(app, "user", SENT_AT)).toEqual(
        Array(2).fill(name === "Post" ? TWZ : `${TWZ} | ${TIME}`),
      );
    });

    test.each([
      ["a loop", `for (const model of [Post, User]) model.x = ["sent_at"];`],
      ["a const", `const model = Post;\nmodel.x = [];\nUser.x = [];`],
      ["a condition", `(flag ? Post : User).x = [];`],
      ["a set", `for (const m of new Set([Post, User])) m.x = [];`],
      ["a pattern", `for (const { m } of [{ m: Post }, { m: User }]) m.x = [];`],
      ["a filter", `[Post, User].filter(Boolean).forEach((m) => { m.x = []; });`],
      ["a cast", `(f("a") as typeof Post | typeof User).x = [];`],
      ["a function", `function f() { return [Post, User]; }\nfor (const m of f()) m.x = [];`],
      ["a push", `const a = [Post];\na.push(User);\nfor (const m of a) m.x = [];`],
      ["an argument", `const f = (k: any) => { k.x = []; };\nf(Post);\nf(User);`],
      ["a reassignment", `let m: any = Post;\nm = User;\nm.x = [];`],
      ["an interface", `interface O { a: typeof Post | typeof User }\n(o: O) => (o.a.x = []);`],
      ["a named callback", `function f(m: any) { m.x = []; }\n[Post, User].forEach(f);`],
      ["a called function", `((k: any, o: any) => { k.x = o.x = []; })(Post, User);`],
      ["a method", `const h = { f(k: any) { k.x = []; } };\nh.f(Post);\nh.f(User);`],
      ["a default", `function f(k: any = Post, o: any = User) { k.x = o.x = []; }\nf();`],
      ["a filled set", `const s = new Set();\ns.add(Post).add(User);\nfor (m of s) m.x = [];`],
      ["a bare loop", `let m: any;\nfor (m of [Post, User]) m.x = [];`],
      ["Array.from", `Array.from([Post, User], (m) => { m.x = []; });`],
      ["a held condition", `(flag ? Post.x : User.x).push("sent_at");`],
      ["a returned list", `const g = () => [Post.x, User.x];\ng()[0].push("sent_at");`],
      ["a pattern assignment", `let l: any;\n({ x: l } = flag ? Post : User);\nl.push("sent_at");`],
      ["a shared list", `User.x = Post.x;\nUser.x.push("sent_at");`],
      ["a field", `class I { m = [Post, User]; f() { this.m[0].x = []; } }`],
      [
        "a constructor",
        `class I { constructor(k) { this.k = k; this.k.x = []; } }\nI(Post, User);`,
      ],
      ["an import", `import { r } from "./r.js";\nf(r, Post, User);\nfor (m of r) m.x = [];`],
      ["an import's field", `import { r } from "./r.js";\nr.m = f(Post, User);\nr.m.x = [];`],
      ["a held row", `const a: any[] = [];\na.push(Post.x, User.x);\na[0].push("sent_at");`],
      ["a list argument", `function f(l: any) { l.push("sent_at"); }\nf(Post.x);\nf(User.x);`],
      ["mapped lists", `const a = [Post.x, User.x];\na.map((l) => l.push("sent_at"));`],
      ["spread lists", `const a = [Post.x, User.x];\nfor (const l of [...a]) l.push("sent_at");`],
      ["a type argument", `export function f(k: Class<Post | User>) { k.x = []; }`],
      ["a union", `export function f(k: typeof Post | typeof User) { k.x = []; }`],
      ["one cast", `(Post as typeof ApplicationRecord).x = [];`],
      ["one of two loops", `for (const m of [Post]) m.x = [];\nfor (const m of [User]) log(m);`],
      ["one copy", `let k: any = Post;\nk.x = [...User.x];\nPost.x = [...User.x];`],
      ["a type parameter", `export function f<T extends typeof Post>(k: T) { k.x = []; }`],
      ["an in-place change to an inherited list", `Post.x.push("sent_at");`],
    ])("types each column %s can write as either time", (how, write) => {
      const app = {
        "app/models/application-record.ts": record(),
        "app/models/post.ts": model("Post"),
        "app/models/user.ts": model("User"),
        "config/initializers/time.ts": `import { ApplicationRecord } from "../../app/models/application-record.js";\nimport { Post } from "../../app/models/post.js";\nimport { User } from "../../app/models/user.js";\n${write.replace(/\bx\b/g, list)}\n`,
      };
      expect(readers(app, "post", SENT_AT)).toEqual(either);
      expect(readers(app, "user", SENT_AT)).toEqual(
        /one |type param/.test(how) ? [TWZ, TWZ] : either,
      );
    });

    const x = (text: string) => text.replace(/\bx\b/g, list);
    const models = (post = "", user = "") => ({
      "app/models/application-record.ts": record(),
      "app/models/post.ts": model("Post", x(post)),
      "app/models/user.ts": model("User", x(user)),
    });
    const both = `import { Post } from "../app/models/post.js";\nimport { User } from "../app/models/user.js";\n`;

    const chain = Array.from({ length: 30 }, (_, i) => {
      const next = `v${(i + 1) % 30}(l)`;
      return `export function v${i}(l: any): any { return l[0] ? ${next} : l[1] ? ${next} : ""; }\n`;
    }).join("");
    const statics = `export class Statics {
  static clear(k: any) { k.x = []; }
  static second(a: any, k: any) { k.x = []; log(a); }
  static via(k: any) { this.clear(k); }
  static taking({ k }: any) { k.x = []; }
  static read(l: any) { return l.join(); }
  static has(l: any, n?: any) { return l.includes("a", n); }
  static same(l: any) { return l; }
  static hoists(l: any) { if (l) { var n = l; } n.push("a"); }
  static push(l: any) { var n = [...l]; n.push("a"); }
  static holds(l: any) { var n = l; this.push([]); return n.join(); }
  static takes({ l }: any) { l.push("a"); }
  static keeps({ l }: any) { this.takes({ l: [] }); return l.join(); }
  static logs(k: any) { log(k); }
  static grows = (l: any) => { l.push("a"); };
  static fills = function (l: any) { l.push("a"); };
  static resets = (k: any) => { k.x = []; };
  static stores(q: any, o: any) { o.l = q; }
  static digs({ a: { l } }: any) { l.push("a"); }
}
export class SubStatics extends Statics {}
export function read(l: any) { return l.join(); }
export function names(l: any): any { const s = l.join(); return l.length > 1 ? s : read(l) || String(l); }
export function selfs(l: any): any { if (l) { const n: any = n ?? "x"; return n; } return ""; }
export function literals(l: any) { return l[0] ? 1 : l[1] ? \`a\` : l.length || 0; }
export function stores(q: any, o: any) { o.l = q; }
export function sums(q: any, o: any) { const t: any = {}; t.l = q; o.n = read(q); o.s = t.l.length; }
${chain}export function same(l: any) { return l; }
export function wraps(l: any) { const o: any = {}; o.l = l; return o; }
export function merges(l: any) { const o: any = {}; Object.assign(o, { l }); return o; }
`;
    const mods = `const mods = await Promise.all([load()]);\n`;
    const adder = `class A { static add(l: any) { l.push("a"); } }\n`;
    const useStatics = `import { Statics, SubStatics, merges, names, read, sums, same, stores, wraps } from "./s.js";\n`;
    const useStored = `${useStatics}const b: any = {};\n`;
    const useAttrs = `import { attrs } from "engine";\n`;
    const useC = `import * as c from "./c.js";\n`;
    const eachIn = (made: string) =>
      `${useC}for (const l of Object.values(${made}) as any[]) l.push("a");`;
    const containers = `export function frozen(l: any) { const o: any = {}; o.l = l; return Object.freeze(o); }
export function spreads(l: any) { const o: any = {}; o.l = l; return { ...o }; }
export function chooses(l: any) { const o: any = {}; o.l = l; return l.length ? o : null; }
export function nests(l: any) { const o: any = {}; o.l = l; return { o }; }
export function aliases(l: any) { const o: any = {}; const r = o; o.l = l; return r; }
export function members(l: any) { const o: any = { i: {} }; o.i.l = l; return o.i; }
export async function waits(l: any) { const o: any = {}; o.l = l; return await o; }
export function indexes(l: any) { return arguments[0]; }
import * as c from "./c.js";
function String(l: any) { return l; } const reg = { has(l: any) { return l; } };
export function some(l: any) { return l; }
export function asks(l: any, r: any) { r.keep(l); return r.has("a"); }
let kept: any;
export function keeps(l: any) { kept = l; }
const tag = (_: any, l: any) => { W.k = l; }; export function keptList() { return kept; }
export class W {
  static k: any;
  static add(l: any) { this.k = l; }
  static put(l: any) { this.k.push(l); }
  static index(l: any) { this.k = arguments[0]; }
  static loop(l: any) { for (this.k of [l]) log(1); }
  static tag(l: any) { tag\`\${l}\`; }
  static get() { return this.k; }
  static fill() { this.k.push("a"); }
  static r(z: any) { return z.join(); }
  static reads(q: any, o: any) { o.n = this.r(q); }
  static has(l: any): any { return l.length; }
  static passes(l: any) { return this.has(l); }
  static run(k: any) { this.hook(k); }
  static hook(k: any) { log(k); }
}
export const store: any = { add(l: any) { this.k = l; }, get() { return this.k; }, read(l: any) { l.join(); } };
class I { k: any; add(l: any) { this.k = l; } get() { return this.k; } } class H { static k: any; static add(l: any) { this.k = l; } static get() { return this.k; } }
export const one = new I(); export const obj = { W: H }; export const M = H;
export const E = class { static k: any; static add(l: any) { this.k = l; } static get() { return this.k; } };
export function curry(l: any) { return () => l; } export function picks(l: any) { return l ? [() => l] : null; } export class Holder { constructor(private l: any) {} get() { return this.l; } } export async function defers(l: any) { return l; }
export function counts(l: any, o: any) { o.l = [arguments.length, arguments[1]]; }
export class Dp { static a(k: any) { this.b(k); } static b(k: any) { log(k); } static c(k: any) { this.d(k); } static d(k: any) { this.e(k); } static e(k: any) { k.x = []; } }
export class Ds extends Dp { static b(k: any) { this.c(k); } }
export class Kept extends W { static has(l: any) { return l; } static hook(k: any) { k.x = []; } }
export class K { constructor(l: any, o: any) { o.l = l; } }
export function late(q: any, o: any) { const t = o; t.l = q; }
export function assigns(q: any, o: any) { Object.assign(o, { l: q }); }
export function rests(...a: any[]) { a[1].l = a[0]; }
export function taken({ l: q, o }: any) { o.l = q; }
export function byIndex(q: any, o: any) { o.l = arguments[0]; }
export function ofIndex(q: any, o: any) { arguments[1].l = q; }
export function loops(q: any, o: any) { for (o.l of [q]) log(1); }
export function computes(q: any, o: any) {
  const t: any = {};
  t.l = q;
  o.a = [q == null, !q, !!q, typeof q, q ? "on" : "off", "n: " + q, \`\${q}\`, q && 1];
  o.b = t.l.join();
  o.c = t.l.includes("a");
}
export function spaces(l: any) { return c.some(l); }
export function holds(l: any) { return reg.has(l); }
export function given(l: any, r: any) { return r.has(l); }
export function strings(l: any) { return String(l); }
export default class {
  static add(l: any) { l.push("a"); }
  static clear(k: any) { k.x = []; }
  static has(l: any) { return l; }
  static keeps(l: any) { return this.has(l); }
}
`;
    const exported = [
      ...containers.matchAll(/export (?:class|async function|function|const) (\w+)/g),
    ];
    const named = (text: string) => {
      const used = exported.flatMap(([, n]) => (RegExp(`\\b${n}\\b`).test(text) ? n : []));
      return `import { ${used} } from "./c.js";\nconst b: any = { errors: [] };\n${text}`;
    };
    const sub = `import { Lists } from "./f.js";
export class Sub extends Lists {
  static up(l: any) { super.add(l); }
  static hook(l: any) { l.push("a"); }
}
`;

    test.each([
      ["push.apply", `Array.prototype.push.apply(Post.x, ["sent_at"]);`],
      ["push.call", `[].push.call(Post.x, "sent_at");`],
      ["a taken push", `const l = Post.x;\nconst { push } = l;\npush.call(l, "sent_at");`],
      ["an Object.assign to the list", `Object.assign(Post.x, ["sent_at"]);`],
      ["defineProperty", `Object.defineProperty(Post, "x", { value: ["sent_at"] });`],
      ["Reflect.set", `Reflect.set(Post, "x", ["sent_at"]);`],
      ["a computed key", `const K = "x";\nPost[K] = ["sent_at"];`],
      ["a computed key's change", `const K = "x";\nPost[K].push("sent_at");`],
      ["this", `function f(this: any) { this.x = []; }\nf.call(Post);`],
      ["an imported function", `import { add } from "./f.js";\nadd(Post.x);`],
      ["a renamed function", `import { add as a } from "./f.js";\na(Post.x);`],
      ["a default function", `import a from "./f.js";\na(Post.x);`],
      ["a namespace's function", `import * as f from "./f.js";\nf.add(Post.x);`],
      ["a second argument", `import { second } from "./f.js";\nsecond(User.x, Post.x);`],
      ["a function's own call", `import { through } from "./f.js";\nthrough(Post.x);`],
      ["imported attributes", `import { attrs } from "./f.js";\nObject.assign(Post, attrs);`],
      ["returned attributes", `import { get } from "./f.js";\nObject.assign(Post, get());`],
      ["typed attributes", `import type { A } from "./f.js";\n(a: A) => Object.assign(Post, a);`],
      ["a rest parameter", `function f(...ls: any[]) { ls[0].push("a"); }\nf(Post.x);`],
      ["a field", `function f(l: any) { store.l = l; store.l.push("a"); }\nf(Post.x);`],
      ["aliased attributes", `import { attrs } from "@app/f.js";\nObject.assign(Post, attrs);`],
      ["cast attributes", `import { attrs } from "./f.js";\nObject.assign<any, any>(Post, attrs);`],
      ["an assigning function", `import { clear } from "./f.js";\nclear(Post);\nlog(User);`],
      ["an assigning this", `import { empty } from "./f.js";\nempty.call(Post);\nlog(User);`],
      ["a list's own function", `import { list } from "./f.js";\nlist().push("sent_at");`],
      ["a list's own const", `import { kept } from "./kept.js";\nkept.x.push("sent_at");`],
      ["defineProperties", `Object.defineProperties(Post, { x: { value: ["sent_at"] } });`],
      ["an imported key", `import { KEY } from "./f.js";\nPost[KEY] = ["sent_at"];`],
      ["a namespace's key", `import * as f from "./f.js";\nReflect.set(Post, f.KEY, []);`],
      ["a package's attributes", `import { attrs } from "engine";\nObject.assign(Post, attrs);`],
      ["a loaded model", `const { Post: P } = await import(FROM);\nP.x = [];`],
      ["a loaded model's name", `{ const { Post } = await import(FROM); Post.x = []; }`],
      ["a loaded module's model", `const m = await import(FROM);\nm.Post.x = [];`],
      ["an inline loaded model", `(await import(FROM)).Post.x = [];`],
      ["a model a then takes", `import(FROM).then(({ Post }) => { Post.x = []; });`],
      ["a module a then takes", `import(FROM).then((m) => { m.Post.x = []; });`],
      ["a namespace's alias", `import * as ms from FROM;\nconst c = ms;\nc.Post.x = [];`],
      [
        "a namespace's type",
        `import type * as M from FROM;\nfunction f(c: typeof M) { c.Post.x = []; }`,
      ],
      ["an import type", `function f(c: typeof import(FROM)) { c.Post.x = []; }`],
      [
        "a package's attributes on an alias",
        `import { attrs } from "engine";\nconst M = Post;\nObject.assign(M, attrs);`,
      ],
      [
        "a model of several loaded",
        `Promise.all([import("../app/models/user.js"), import(FROM)]).then(([, { Post }]) => { Post.x = []; });`,
      ],
      ["one of several loaded", `const [m] = await Promise.all([import(FROM)]);\nm.Post.x = [];`],
      ["a defaulted parameter's key", `import { taking } from "./f.js";\ntaking({ l: Post.x });`],
      ["an assigned parameter", `import { assigning } from "./f.js";\nassigning(Post.x);`],
      [
        "a parameter property",
        `import { get } from "./f.js";\nclass Q { constructor(private l: any) { get(l); } go() { this.l.pop(); } }\nnew Q(Post.x);`,
      ],
      [
        "a loaded function",
        `const { clearSecond } = await import("./f.js");\nclearSecond(User, Post);`,
      ],
      ["a then's function", `import("./f.js").then(({ clearSecond: c }) => c(User, Post));`],
      ["a model a loop takes", `for await (const { Post } of [load()]) Post.x = [];`],
      ["a function's model", `{ const { Post } = await load(); Post.x = []; }`],
      ["a function's module's model", `const m = await load();\nconst { Post: P } = m;\nP.x = [];`],
      ["a model a function's then takes", `load().then(({ Post }) => { Post.x = []; });`],
      ["a module a function's then takes", `load().then((m) => { m.Post.x = []; });`],
      ["a module of several functions", `const [m] = await Promise.all([load()]);\nm.Post.x = [];`],
      ["a module a loop takes", `for (const m of await Promise.all([load()])) m.Post.x = [];`],
      ["a module assigned later", `let m;\nm = await load();\nm.Post.x = [];`],
      ["a module a function loads", `const m = await load();\nm.Post.x = [];`],
      ["a cast key", `import { KEY } from "./f.js";\nPost[(KEY as any)] = [];`],
      ["a static method", `import { Lists } from "./f.js";\nLists.add(Post.x);`],
      ["a static method's this", `import { Lists } from "./f.js";\nLists.via(Post.x);`],
      ["a static method's class", `import { Lists } from "./f.js";\nLists.named(Post.x);`],
      ["one parameter of two", `import { clearSecond } from "./f.js";\nclearSecond(User, Post);`],
      ["a loop over held modules", `${mods}for (const { Post } of mods) Post.x = [];`],
      ["a held module's callback", `${mods}mods.forEach(({ Post }) => { Post.x = []; });`],
      [
        "a loop in a then",
        `Promise.all([load()]).then((ms) => { for (const { Post } of ms) Post.x = []; });`,
      ],
      [
        "a parenthesized loop",
        `for (const { Post } of (await Promise.all([load()]))) Post.x = [];`,
      ],
      ["an indexed module", `{ const { Post } = (await Promise.all([load()]))[0]; Post.x = []; }`],
      ["a defaulted module", `{ const { Post } = (await load()) ?? {}; Post.x = []; }`],
      ["a chosen module", `{ const { Post } = c ? await load() : await load(); Post.x = []; }`],
      ["a module's member", `{ const Post = (await load()).Post; Post.x = []; }`],
      ["a model taken later", `{ let Post; ({ Post } = await load()); Post.x = []; }`],
      ["a model renamed later", `let P;\n({ Post: P } = await load());\nP.x = [];`],
      ["a static method's model", `${useStatics}Statics.clear(Post);\nlog(User);`],
      ["a static method's second model", `${useStatics}Statics.second(User, Post);`],
      ["a static method's own call's model", `${useStatics}Statics.via(Post);`],
      ["a static method's taken model", `${useStatics}Statics.taking({ k: Post, o: User });`],
      [
        "a static method's model in a function",
        `${useStatics}function f(k: any) { Statics.clear(k); }\nf(Post);\nlog(User);`,
      ],
      ["a static method's alias", `${useStatics}const c = Statics.clear;\nc(Post);\nlog(User);`],
      ["a taken static method", `${useStatics}const { clear } = Statics;\nclear(Post);`],
      ["a static method by key", `${useStatics}Statics["clear"](Post);\nlog(User);`],
      ["a static alias's list", `${useStatics}const c = Statics.grows;\nc(Post.x);`],
      ["a taken static method's list", `${useStatics}const { grows } = Statics;\ngrows(Post.x);`],
      ["a static method by key's list", `${useStatics}Statics["grows"](Post.x);`],
      ["an heir's model", `import { Kept, W } from "./c.js";\nKept.run(Post);\nW.run(User);`],
      [
        "a module passed as any",
        `import * as ms from FROM;\nfunction g(m: any) { m.Post.x = []; }\ng(ms);\nlog(User);`,
      ],
      ["a module held as any", `let m: any;\nm = await import(FROM);\nm.Post.x = [];`],
      ["attributes in a loop", `${useAttrs}for (const m of [Post]) Object.assign(m, attrs);`],
      ["attributes passed on", `${useAttrs}((k: any) => Object.assign(k, attrs))(Post);`],
      ["a static method as a callback", `${useStatics}[Post].forEach(Statics.clear);\nlog(User);`],
      ["an inherited static method's model", `${useStatics}SubStatics.clear(Post);`],
      ["an inherited static method", `import { Sub } from "./sub.js";\nSub.add(Post.x);`],
      [
        "a local class's inherited static method",
        `import { Lists } from "./f.js";\nclass Own extends Lists {}\nOwn.add(Post.x);`,
      ],
      ["a file's own inherited static method", `${adder}class B extends A {}\nB.add(Post.x);`],
      ["super in a static method", `import { Sub } from "./sub.js";\nSub.up(Post.x);`],
      [
        "super in a file's own static method",
        `${adder}class B extends A { static up(l: any) { super.add(l); } }\nB.up(Post.x);`,
      ],
      ["an overriding static method", `import { Sub } from "./sub.js";\nSub.call(Post.x);`],
      ["a returned list", `${useStatics}const s = Statics.same(Post.x);\ns.push("a");`],
      ["a function's returned list", `import { same } from "./s.js";\nsame(Post.x).push("a");`],
      [
        "a static method taking a list as a callback",
        `${useStatics}[{ l: Post.x }].forEach(Statics.takes);`,
      ],
      [
        "a loaded class's static method",
        `const { Statics: S } = await import("./s.js");\nS.clear(Post);\nlog(User);`,
      ],
      ["a static arrow function", `${useStatics}Statics.grows(Post.x);`],
      ["a static function expression", `${useStatics}Statics.fills(Post.x);`],
      ["a static arrow function's model", `${useStatics}Statics.resets(Post);\nlog(User);`],
      ["a taken list assigned to its object", `${useStored}b.l = Post.x;\nStatics.takes(b);`],
      [
        "a taken list merged into its object",
        `${useStored}Object.assign(b, { l: Post.x });\nStatics.takes({ ...b });`,
      ],
      [
        "a taken list in a built object",
        `${useStatics}const mk = () => { const o: any = {}; o.l = Post.x; return o; };\nStatics.takes(mk());`,
      ],
      [
        "a taken list in an instance",
        `${useStatics}class H { l: any; constructor() { this.l = Post.x; } }\nStatics.takes(new H());`,
      ],
      ["a taken list a level down", `${useStored}b.l = Post.x;\nStatics.digs({ a: b });`],
      ["a spread module", `{ const { Post } = { a: 1, ...(await load()) }; Post.x = []; }`],
      ["a returned object's list", `${useStatics}Object.values(wraps(Post.x))[0].push("a");`],
      [
        "a returned merged object's list",
        `${useStatics}const r = merges(Post.x);\nr["l"].push("a");`,
      ],
      ["a returned frozen object", eachIn("c.frozen(Post.x)")],
      ["a returned spread object", eachIn("c.spreads(Post.x)")],
      ["a returned chosen object", eachIn("c.chooses(Post.x)")],
      ["a returned nested object", eachIn("c.nests(Post.x).o")],
      ["a returned aliased object", eachIn("c.aliases(Post.x)")],
      ["a returned member object", eachIn("c.members(Post.x)")],
      ["a returned awaited object", eachIn("await c.waits(Post.x)")],
      ["a returned argument by index", `${useC}c.indexes(Post.x).push("a");`],
      ["a returned namespace call", `${useC}c.spaces(Post.x).push("a");`],
      ["a returned object's call", `${useC}c.holds(Post.x).push("a");`],
      ["a returned argument's call", `${useC}c.given(Post.x, log).push("a");`],
      ["a returned shadowing call", `${useC}c.strings(Post.x).push("a");`],
      ["a returned static call", `import D from "./c.js";\nD.keeps(Post.x).push("a");`],
      ["an anonymous class's static method", `import D from "./c.js";\nD.add(Post.x);`],
      [
        "an anonymous class's static method's model",
        `import D from "./c.js";\nD.clear(Post);\nlog(User);`,
      ],
      [
        "a stored list",
        `${useStored}stores(Post.x, b);\nfor (const l of Object.values(b)) l.pop();`,
      ],
      ["a stored list by key", `${useStored}stores(Post.x, b);\nb[key].push("a");`],
      ["a static's stored list", `${useStored}Statics.stores(Post.x, b);\nb[key].pop();`],
      ["a list a static keeps", `${useC}c.W.add(Post.x);\nc.W.get().push("a");`],
      ["a list a static collects", `${useC}c.W.put(Post.x);\nc.W.get()[0].push("a");`],
      ["a list a static fills", `${useC}c.W.add(Post.x);\nc.W.fill();`],
      [
        "a named class's list",
        `import { W } from "./c.js";\nexport function go() { W.add(Post.x); W.get().push("a"); }`,
      ],
      ...["store", "one", "obj.W", "M", "E"].flatMap((s) => [
        [`a list ${s} keeps`, named(`${s}.add(Post.x);\n${s}.get().push("a");`)],
        [`a list ${s} keeps in a module`, `${useC}c.${s}.add(Post.x);\nc.${s}.get().push("a");`],
      ]),
      ["a returned function's list", named(`curry(Post.x)().push("a");`)],
      ["a chosen function's list", named(`picks(Post.x)![0]().push("a");`)],
      ["a new namespaced class's list", `${useC}new c.Holder(Post.x).get().push("a");`],
      ["a list beside a hole", `(([, l]: any) => l.push("a"))([1, Post.x]);`],
      ["an async list", named(`defers(Post.x).catch(log).finally(log).then((l) => l.push("a"));`)],
      ["an overridden middle method's model", named(`Ds.a(Post);\nDp.a(User);`)],
      ["a module held as an any const", `const m: any = await import(FROM);\nm.Post.x = [];`],
      ["a module loaded as any", `import(FROM).then((m: any) => { m.Post.x = []; });`],
      ["a module cast to any", `((await import(FROM)) as any).Post.x = [];`],
      [
        "a model taken from any",
        `import * as ms from FROM;\nfunction g(m: any) { const { Post: P } = m; P.x = []; }\ng(ms);`,
      ],
      ["a named class's list at the top", named(`W.add(Post.x);\nW.get().push("a");`)],
      ["a named class's filled list", named(`W.add(Post.x);\nW.fill();`)],
      ["a named class's field", named(`W.add(Post.x);\nW.k.push("a");`)],
      ["a named function's kept list", named(`keeps(Post.x);\nkeptList().push("a");`)],
      ["a kept list in a function", named(`() => { keeps(Post.x); keptList().push("a"); };`)],
      ["an alias's stored list", named(`late(Post.x, b);\nb[key].push("a");`)],
      ["an assigned stored list", named(`assigns(Post.x, b);\nb[key].push("a");`)],
      ["a rest argument's stored list", named(`rests(Post.x, b);\nb[key].push("a");`)],
      ["a taken stored list", named(`taken({ l: Post.x, o: b });\nb[key].push("a");`)],
      ["a constructor's stored list", named(`new K(Post.x, b);\nb[key].push("a");`)],
      ["a list stored by index", named(`byIndex(Post.x, b);\nb[key].push("a");`)],
      ["a list stored on an index", named(`ofIndex(Post.x, b);\nb[key].push("a");`)],
      ["a list a loop stores", named(`loops(Post.x, b);\nb[key].push("a");`)],
      [
        "a list stored on a member",
        named(`class S { s: any = {}; go() { late(Post.x, this.s); this.s[key].push("a"); } }`),
      ],
      ["an overriding method's list", named(`Kept.passes(Post.x).push("a");`)],
      ["a list a module keeps", `${useC}c.keeps(Post.x);\nc.keptList().push("a");`],
      ["a list kept by index", `${useC}c.W.index(Post.x);\nc.W.get().push("a");`],
      ["a list kept by a loop", `${useC}c.W.loop(Post.x);\nc.W.get().push("a");`],
      ["a list kept by a tag", `${useC}c.W.tag(Post.x);\nc.W.get().push("a");`],
      ["a list stored on a cast object", `${useStored}stores(Post.x, b as any);\nb[key].pop();`],
      ["a kept list's reader", `${useC}c.asks(Post.x, log).push("a");`],
      ["a hoisted var", `${useStatics}Statics.hoists(Post.x);`],
      ["a parenthesized type", `(k: Class<(Post)>) => { k.x = []; };`],
      ["an intersection", `(k: Class<Post & Foo>) => { k.x = []; };`],
      ["a constructor type", `(k: new () => Post) => { k.x = []; };`],
      ["an imported array", `import { MODELS } from "./f.js";\nfor (const m of MODELS) m.x = [];`],
      ["an imported alias", `import type { K } from "./f.js";\n(k: K) => { k.x = []; };`],
      [
        "a returned array",
        `import { models } from "./f.js";\nmodels().forEach((m) => { m.x = []; });`,
      ],
    ])("follows %s to the one model it writes", (_, write) => {
      const app = {
        ...models('\n  static x = ["a"];\n', '\n  static x = ["a"];\n'),
        "config/f.ts": x(
          `import { Post } from "../app/models/post.js";\nimport { User } from "../app/models/user.js";\nexport const MODELS = [Post];\nexport const others = [User];\nexport type K = typeof Post;\nexport function models() { return [Post]; }\nexport function clear(k: any) { k.x = []; }\nexport function empty(this: any) { this.x = []; }\nexport function list() { return Post.x; }\nexport function add(l: any) { l.push("sent_at"); }\nexport default function byDefault(l: any) { l.push("sent_at"); }\nexport function second(a: any, l: any) { a.join(); l.push("sent_at"); }\nexport function through(l: any) { add(l); }\nexport interface A { x: string[] }\nexport const KEY = "x";\nexport class Lists { static add(l: any) { l.push("a"); } static via(l: any) { this.add(l); } static named(l: any) { Lists.via(l); } static call(l: any) { this.hook(l); } static hook(l: any) { l.join(); } }\nexport function taking({ l }: any = {}) { l.push("a"); }\nexport function assigning(q: any) { const o: any = {}; o.l = q; let l: any; ({ l } = o); l.push("a"); }\nexport function clearSecond(a: any, k: any) { k.x = []; log(a); }\nexport const attrs = { x: ["sent_at"] };\nexport function get() { return { x: ["sent_at"] }; }\n`,
        ),
        "config/s.ts": x(statics),
        "config/sub.ts": x(sub),
        "config/c.ts": x(containers),
        ...(write.includes("kept") && {
          "config/kept.ts": x(
            `import { Post } from "../app/models/post.js";\nexport const kept = { x: Post.x };\n`,
          ),
        }),
        "node_modules/engine/package.json": '{ "types": "index.d.ts" }',
        "node_modules/engine/index.d.ts": x("export declare const attrs: { x: string[] };\n"),
        "config/time.ts": `${both}const load = () => import("../app/models/post.js");\n${x(write.replace("FROM", '"../app/models/post.js"'))}\n`,
      };
      expect(readers(app, "post", SENT_AT)).toEqual(either);
      expect(readers(app, "user", SENT_AT)).toEqual([TWZ, TWZ]);
    });

    const linkedFiles = {
      "svc.ts": `export class Svc { constructor(private k: any) {} run() { this.k.x = []; } }
export class Sub extends Svc { constructor(a: any, k: any) { super(k); log(a); } }`,
      "reg.ts": `let kept: any;
export let reg: any;
export function keeps(l: any) { kept = l; }
export function keptList() { return kept; }
export function setReg(l: any) { reg = l; }`,
      "mix.ts": `const Mix = (B: any) => class extends B { static add(l: any) { this.k = l; } static get() { return this.k; } };
export class Mixed extends Mix(Object) {}`,
      "ds.ts": `export class Dp { static a(k: any) { const self = this; self.b(k); } static b(k: any) { log(k); } static n(k: any) { (this as any)[name](k); } }
export class Ds extends Dp { static b(k: any) { k.x = []; } }`,
      "fns.ts": `export async function curry(l: any) { return () => l; }
export function listed(l: any) { return [() => l]; }
export function named(l: any) { return { g: () => l }; }
export function write(k: any) { ({ v: k.x } = { v: [] } as any); }
export function each(k: any) { [k.x] = [[]]; }
export function second(a: any, b: any, o: any) { const [, q] = arguments as any; o.l = q; }
export namespace N {
  export function clear(k: any) { k.x = []; }
  export function logs(k: any) { log(k); }
  export namespace M { export function push(l: any) { l.push("a"); } }
}
export namespace A.B { export function clear(k: any) { k.x = []; } }`,
      "inst.ts": `export class S { f(k: any) { k.x = []; } g(k: any) { log(k); } h = (k: any) => { this.f(k); }; }
export class W { static f(k: any) { k.x = []; } static g(k: any) { log(k); } static e = function (k: any) { k.x = []; }; }`,
      "runs.ts": `export class C { f(k: any) { k.x = []; } }
export class D extends C { f(k: any) { log(k); } }
export class U extends C { f(k: any) { super.f(k); } }
export class Held { constructor(public k: any) {} f() { this.k.x = []; } }
export class HeldD extends Held { f() { log(this.k); } }
export class Ro { constructor(private k: any) {} f() { log(this.k); } g() { this.k.x = []; } }`,
      "heirs.ts": `export class Root { f(k: any) {} run(k: any) { this.f(k); } }
export class Heir extends Root { f(k: any) { k.x = []; } }
export class Leaf extends Heir {}
export class Outer { static Parent = class {}; static build() { return class extends this.Parent { f(k: any) { k.x = []; } }; } }`,
      "keep.ts": `const a: any[] = [];
export function put(l: any) { a.push(l); }
export function all() { return a; }
export class K { static l: any; static set(k: any) { K.l = k; } static get() { return K.l; } }`,
      "store.ts": `class S { l: any; add(k: any) { this.l = k; } rd() { this.l.join(); } go() { this.l.push("a"); } }
export const store = new S();`,
      "clear.ts": `export default function (k: any) { k.x = []; }`,
      "again.ts": `import f from "./clear.js";\nexport const q = f;`,
      "barrel.ts": `export * from "../app/models/post.js";`,
      "resets.ts": `export class Resets { m: any; use(k: any) { this.m = k; return this; } set model(k: any) { this.m = k; } show() { log(this.m); } reset() { this.m.x = []; } }
export class Logs { f(k: any) { log(k); } }
export class Opts { s = new Logs(); constructor(o: { n: number }) { Object.assign(this, o); } go(k: any) { this.s.f(k); } }
export class Fills { static k: any; static add(l: any) { this.k = l; } static fill() { this.k.push("a"); } static empty() { this.k.x = []; } static get() { return this.k; } }`,
      "calls.ts": `export class Call { static call(k: any) { return new this(k).run(); } constructor(private k: any) {} run() { this.k.x = []; } }
export class CallReads { static call(k: any) { return new this(k).run(); } constructor(private k: any) {} run() { log(this.k); } }
export class CallNow { static call(k: any) { return new this(k); } constructor(k: any) { k.x = []; } }
export class CallSets { k: any; static call(k: any) { return new this(k).run(); } constructor(k: any) { this.k = k; } run() { this.k.x = []; } }
export class CallList { static call(l: any) { return new this(l).run(); } constructor(private l: any) {} run() { this.l.push("a"); } }
export class Application { static call(k: any) { return new this(k).run(); } constructor(protected k: any) {} run() {} }
export class Writes extends Application { run() { this.k.x = []; } }
export class Reads extends Application { run() { log(this.k); } }
export class Chains { constructor(private k: any) {} run() { new CallSets(this.k).run(); } }`,
      "actions.ts": `export class Actions { index(k: any) { this.reset(k); } reset(k: any) {} }`,
    };
    const importing = (text: string) => {
      const imports = Object.entries(linkedFiles).flatMap(([file, source]) => {
        const exported = [...source.matchAll(/^export (?:async )?(?!default)\w+ (\w+)/gm)];
        const used = exported.filter(([, name]) => RegExp(`\\b${name}\\b`).test(text));
        const names = used.map(([, name]) => name);
        return names.length > 0 ? `import { ${names} } from "./${file.slice(0, -3)}.js";\n` : [];
      });
      if (/\bms\b/.test(text)) imports.push(`import * as ms from "../app/models/post.js";\n`);
      if (/\bbar\b/.test(text)) imports.push(`import * as bar from "./barrel.js";\n`);
      return imports.join("") + text;
    };
    const listed = models('\n  static x = ["a"];\n', '\n  static x = ["a"];\n');
    const expectOnlyPost = (app: Record<string, string>) => {
      expect(readers(app, "post", SENT_AT)).toEqual(either);
      expect(readers(app, "user", SENT_AT)).toEqual([TWZ, TWZ]);
    };
    const logs = "const o: any = { s: new Logs() }; ";
    const assign = "Object.assign(o, d); o.s.f(Post);";
    const linkedApp = (write: string, third: string) => {
      const files = Object.entries({ ...linkedFiles, "third.ts": importing(third) });
      return {
        ...listed,
        ...Object.fromEntries(files.map(([file, text]) => [`config/${file}`, x(`${text}\n`)])),
        "config/time.ts": both + x(importing(`${write}\nlog(User);\n`)),
      };
    };

    test.each<[string, string, string?]>([
      ["a parameter property", `new Svc(Post).run();`],
      ["a parameter property super sets", `new Sub(1, Post).run();`],
      ["a list a third file changes", `keeps(Post.x);`, `keptList().push(1);`],
      ["an exported let a third file changes", `setReg(Post.x);`, `reg.push(1);`],
      ["an exported instance a third file changes", `store.add(Post.x);`, `store.go();`],
      ["a model a mixin's static keeps", `Mixed.add(Post);\nMixed.get().x = [];`],
      ["a list a mixin's static keeps", `Mixed.add(Post.x);\nMixed.get().push("a");`],
      ["a static called through a held this", `Ds.a(Post);`],
      ["a static called by a computed key", `Ds.n(Post);`],
      ["an async function's function", `curry(Post.x).then((f: any) => { f().push("a"); });`],
      ["a function a pattern takes", `const [g] = listed(Post.x);\ng().push("a");`],
      ["a function an object pattern takes", `const { g } = named(Post.x);\ng().push("a");`],
      ["functions a loop calls", `for (const g of listed(Post.x)) g().push("a");`],
      ["functions forEach calls", `listed(Post.x).forEach((g: any) => g().push("a"));`],
      ["functions map calls", `listed(Post.x).map((g: any) => g())[0].push("a");`],
      ["an instance method", `new S().f(Post);\nnew S().g(User);`],
      ["an instance's arrow function", `new S().h(Post);`],
      ["a static function", `W.e(Post);\nW.g(User);`],
      ["a middle class's override", `new Leaf().run(Post);`],
      ["a method super calls", `new U().f(Post);`],
      ["an array a third file changes", `put(Post.x);`, `all()[0].push(1);`],
      ["models a third file loops over", `put(Post);`, `for (const k of all()) k.x = [];`],
      ["a class static a third file changes", `K.set(Post.x);`, `K.get().push(1);`],
      ["a class assigned to a local", `let L: any;\nL = W;\nL.f(Post);\nL.g(User);`],
      ["an instance assigned later", `let s: any;\ns ??= new S();\ns.f(Post);\ns.g(User);`],
      ["an annotated instance", `const s: S = make();\ns.f(Post);\ns.g(User);`],
      ["a chosen instance", `const s = c ? new S() : null;\ns?.f(Post);\ns?.g(User);`],
      ["a loop's instance", `for (const s of [new S()]) s.f(Post);`],
      ["an object's instance", `const o = { s: new S() };\no.s.f(Post);\no.s.g(User);`],
      ["a dotted namespace's function", `A.B.clear(Post);`],
      ["a property", `class H { s = new S(); go() { this.s.f(Post); this.s.g(User); } }`],
      ["a held parameter", `class H { constructor(private s: S) {} go() { this.s.f(Post); } }`],
      ["an instance a function makes", `const mk = () => new S();\nmk().f(Post);\nmk().g(User);`],
      ["a function exported again", `q(Post);`],
      ["an anonymous default function", `import f from "./clear.js";\nf(Post);`],
      ["a namespace's function", `N.clear(Post);\nN.logs(User);`],
      ["a nested namespace's function", `N.M.push(Post.x);`],
      ["a module's values", `for (const k of Object.values(ms) as any) k.x = [];`],
      ["a barrel's entries", `for (const [, k] of Object.entries(bar) as any) k.x = [];`],
      ["a function's assignment pattern", `write(Post);`],
      ["a function's array pattern", `each(Post);`],
      ["a parameter pattern", `function g({ Post: P }: any) { P.x = []; }\ng(ms);`],
      ["an assignment pattern", `let P: any;\n({ Post: P } = ms as any);\nP.x = [];`],
      ["a taken argument", `const b: any = {};\nsecond(User.x, Post.x, b);\nb.l.push(1);`],
      ["a static field a third file changes", `Fills.add(Post.x);`, `Fills.fill();`],
      [
        "a static field of a class a third file hands over",
        `Fills.add(Post.x);`,
        `app.use(Fills);`,
      ],
    ])("follows %s in a linked file to the one model it writes", (_, write, third = "") => {
      expectOnlyPost(linkedApp(write, third));
    });

    const typed = `class H { s: any = new Logs(); constructor(o: { n: number }) { Object.assign(this, o); } go() { this.s.f(Post); } } const a = { n: 1, s: new S() }; new H(a).go();`;
    const items = "const l: any[] = [new Logs()]; ";
    const hidden = `${items}l[0] = new S(); l[0].f(Post); ## ${items}l.fill(new S()); l[0].f(Post);
${items}l.push(...l, new S()); l[0].f(Post); ## ${items}l.splice(0, ...[1, new S()]); l[0].f(Post); ## ${items}l.splice(...[0, 1, new S()]); l[0].f(Post);
${items}l.splice(0, 1, new S()); l[0].f(Post); ## ${items}[l[0]] = [new S()]; l[0].f(Post);
const o: any = { a: { s: new Logs() } }; Object.assign(o, { a: { s: new S() } }); o.a.s.f(Post);
const o: any = { a: { s: new Logs() } }; [o.a] = [{ s: new S() }]; o.a.s.f(Post);
class H { a: any = { s: new Logs() }; constructor(o: any) { Object.assign(this, o); } go() { this.a.s.f(Post); } } new H({ a: { s: new S() } }).go();
const o: any = { zs: [new Logs()] }; Object.assign(o, { zs: [new S()] }); o.zs[0].f(Post);
const o: any = { c: Logs }; Object.assign(o, { c: S }); new o.c().f(Post);
const o: any = { f(k: any) { log(k); } }; [o.f] = [N.clear]; o.f(Post);
class H { s: any = new Logs(); use(v: any) { this.s = v; } go() { this.s.f(Post); } } const h = new H(); h.use(new S()); h.go();
class H { constructor(private s: any = new Logs()) {} go() { this.s.f(Post); } } new H(new S()).go();
function go(s: any = new Logs()) { s.f(Post); } go(new S());`;
    const linkedForms = `interface Hd { s: any } class K { h: Hd; constructor(h: any) { Object.assign(this, { h }); } go() { this.h.s = new S(); } } const o: any = { s: new Logs() }; new K(o).go(); o.s.f(Post);
class CleanJob extends Actions { reset(k: any) { k.x = []; } } export { CleanJob }; export function go(a: Actions) { a.index(Post); }
class H { s: any = new Logs(); constructor() { Object.assign(this, { s: new S() }); } go() { this.s.f(Post); } } new H().go();
export class PostsController extends Actions { create() { this.index(Post); } reset(k: any) { k.x = []; } }
class H { s: any = new Logs(); go() { this.s.f(Post); } } const h = new H(); h.s = new S(); h.go();
const o: any = { s: new Logs() }; function h(a: any) { a.s = new S(); } h(o); o.s.f(Post);
async function mk() { return new S(); } let s: any; s = await mk(); s.f(Post);
function go(o: any) { o.reset(); } const r = new Resets(); r.use(Post); go(r);
const r = new Resets(); Object.assign(r, pairs(["model", Post])); r.reset(); ## CallSets.call(Post);
const o: any = { s: new Logs() }; const a = o; a.s = new S(); o.s.f(Post); ## CallList.call(Post.x);
const r = new Resets(); r.use(Post); const { reset } = r; reset.call(r); ## new Chains(Post).run();
${logs}Object.defineProperty(o, "s", { value: new S() }); o.s.f(Post); ## [new S()].at(0)!.f(Post);
const o: any = {}; Object.assign(o, { s: new S() }); o.s.f(Post); ## Fills.add(Post); Fills.empty();
const r = new Resets(); Reflect.set(r, "model", Post); r.reset(); ## new Resets().use(Post).reset();
${logs}const d = {}; Object.assign(d, { s: new S() }); ${assign} ## Fills.add(Post.x); Fills.fill();
const m = new Map(); m.set("a", new S()); m.get("a")!.f(Post); ## [1].map(() => new S())[0].f(Post);
function g({ s }: { s: S }) { s.f(Post); } g({ s: new S() }); ## const [s] = [new S()]; s.f(Post);
const o: any = { s: new Logs() }; o.s = new S(); o.s.f(Post); ## CallNow.call(Post);
class G { get s() { return new S(); } } new G().s.f(Post); ## Call.call(Post); CallReads.call(User);
for (const [, a] of new Map([["a", new S()]])) a.f(Post); ## ${logs}[o.s] = [new S()]; o.s.f(Post);
const m = new Map([["a", new S()]]); m.get("a")!.f(Post); ## Writes.call(Post); Reads.call(User);
for (const n of Object.keys(ms)) (ms as any)[n].x = []; ## const l: S[] = make(); l[0].f(Post);
${logs}const d = {}; (d as any).s = new S(); ${assign} ## Fills.add(Post.x); (Fills as any)[name]();
const m: Map<string, S> = make(); m.get("a")!.f(Post); ## ${logs}for (o.s of [new S()]) o.s.f(Post);
${logs}Object.assign(o, { s: new S() }); o.s.f(Post); ## [new S()].forEach((s) => s.f(Post));
const s = await Promise.resolve(new S()); s.f(Post); ## ${logs}Object.assign(o, other); o.s.f(Post);
const r: any = new Resets(); r.use(Post); r[name]();
const { s } = { s: new S() }; s.f(Post); s.g(User);
${logs}({ s: o.s } = { s: new S() }); o.s.f(Post); ## ${logs}const d: {} = { s: new S() }; ${assign}
const r = new Resets(); r.model = Post; r.reset();
${logs}(o as any).s = new S(); o.s.f(Post); ## ${logs}o!.s = new S(); o.s.f(Post);
${logs}(o).s = new S(); o.s.f(Post); ## ${logs}Reflect.set(o, "s", new S()); o.s.f(Post);
${hidden}
(await new Promise<any>((r) => r(new S()))).f(Post); ## const o: any = new Object(new S()); o.f(Post);
const p = new Promise<any>((r) => r(new S())); p.then((s: any) => s.f(Post));
class K { model(k: any) { k.x = []; } } class R { private as: Map<string, any> = new Map(); add() { this.as.get("a").fill(new K(), Post); } } new R().add();
class K { model(k: any) { k.x = []; } } class R { private as: App[] = []; add() { this.as[0].fill(new K(), Post); } } new R().add();
class K { model(k: any) { k.x = []; } } const as = Array.from(make()); as[0].fill(new K(), Post);
class K { model(k: any) { k.x = []; } } const fs: any[] = make(); fs[0](new K(), Post);
class K { model(k: any) { k.x = []; } } const { w = new Map() } = make(); w.fill(new K(), Post);
class K { model(k: any) { k.x = []; } } export function go({ w = new Map() }: any) { w.fill(new K(), Post); }
class K { model(k: any) { k.x = []; } } let w = new Map() as any; w = make(); w.fill(new K(), Post);
class P { s: any = new Logs(); go() { this.s.f(Post); } } abstract class Q extends P { s = new S(); } class Z extends Q {} new Z().go();
class P { s: any = new Logs(); go() { this.s.f(Post); } } class Q extends P { constructor(public s: any) { super(); } } new Q(new S()).go();
class P { static s: any = new Logs(); static go() { this.s.f(Post); } } class Q extends P { static s: any = new S(); } Q.go();
class P { s: any = new Logs(); go() { this.s.f(Post); } } class Q extends P { s: any = new Logs(); } class Z extends Q { constructor(public s: any) { super(); } } new Z(new S()).go();
class P { s: any = new Logs(); } class Q extends P { constructor(public s: any) { super(); } run() { this.s.f(Post); } } new Q(new S()).run();
function g(): Logs | App { return make(); } g().f(Post);
class G { get s(): Logs | App { return make(); } } new G().s.f(Post);
class H extends S { x = new Logs(); } const h = new H(); (h.x ?? h).f(Post);
class H extends S { x = new Logs(); } function go(h: H) { (h.x ?? h).f(Post); } go(new H());
class H extends S { x = new Logs(); } const h = new H(); for (const t of [h.x, h]) t.f(Post);
class K { set model(k: any) { k.x = []; } } app.fill(new K(), Post); ## app.fill(Post, new S());
class K { model(k: any) { k.x = []; } } app.fill(new K(), Post); ## app.fill(new Resets(), Post);
class H { constructor(private s: any = new Logs()) {} go() { this.s.f(Post); } } new H(make()).go();
function go(s: any = new Logs()) { s.f(Post); } go(make()); ## ${typed}
const o = { s: new Logs(), ...opts }; o.s.f(Post); ## ${logs}(<any>o).s = new S(); o.s.f(Post);
class P { s: any = new Logs(); go() { this.s.f(Post); } } class Q extends P { s = new S(); } new Q().go();
interface I { f(k: any): void } const s: I = new S(); s.f(Post);
interface I { f(k: any): void } const s: I = make(); s.f(Post);
interface I { f(k: any): void } (new S() as I).f(Post);
interface I { f(k: any): void } (make() as I).f(Post);
interface I { f(k: any): void } class H { s: I = new S(); go() { this.s.f(Post); } } new H().go();
interface I { f(k: any): void } class H { s: I = make(); go() { this.s.f(Post); } } new H().go();
type L = S; const s: L = new S(); s.f(Post);
type L = S; const s: L = make(); s.f(Post);
function g(): any { return new S(); } g().f(Post);
function g(): any { return make(); } g().f(Post);
class B { m(): this { return this; } f(k: any) { k.x = []; } } new B().m().f(Post);
class B { m(): this { return make(); } f(k: any) { log(k); } } new B().m().f(Post);
const s: Logs | App = make(); s.f(Post);
interface I { f(k: any): void } function go(s: I) { s.f(Post); } go(make());
interface I { f(k: any): void } export function go(s: I) { s.f(Post); }
const l: S[] = []; l.push(make()); for (const s of l) s.f(Post);
const l: Logs[] = []; l.push(new S() as any); for (const s of l) s.f(Post);
const l: App[] = []; l.push(make()); for (const s of l) s.f(Post);
const l: (Logs | App)[] = []; l.push(make()); for (const s of l) s.f(Post);
const m: Map<string, App> = new Map(); m.set("a", make()); m.get("a")!.f(Post);
const m: Map<Logs, App> = new Map(); m.set(new Logs(), make()); m.get(a)!.f(Post);
class K { model(k: any) { k.x = []; } } async function g(): Promise<App> { return make(); } (await g()).fill(new K(), Post);
class K { model(k: any) { k.x = []; } } async function g(): Promise<Map<any, any> | App> { return make(); } (await g()).fill(new K(), Post);
class K { model(k: any) { k.x = []; } } const w: Map<string, App> = new Map(); for (const [, m] of w.entries()) m.fill(new K(), Post);
class K { model(k: any) { k.x = []; } } class H { w: Map<string, App> = new Map(); go() { const { w } = this; w.get("a")!.fill(new K(), Post); } } new H().go();
type L = Logs | App; const s: L = make(); s.f(Post);
const l: App[] = []; register(l); l[0].f(Post);
const l: App[] = []; register(l); l.forEach((s) => s.f(Post));
const m = new Map<App, Logs>(); m.set(make(), new Logs()); for (const [s] of m) s.f(Post);
const l: (Logs | { f(k: any): void })[] = []; l.push(make()); for (const s of l) s.f(Post);
const l: (Logs | any)[] = []; l.push(make()); for (const s of l) s.f(Post);
interface I { f(k: any): void } class H { s: I | null = null; go() { this.s?.f(Post); } } make(new H());
interface I { f(k: any): void } function g(): I { if (a) return make(); return new Logs(); } g().f(Post);
class K { model(k: any) { k.x = []; } } class H { w: Map<any, any> = new Map(); } const { w } = a ? new H() : make(); w.fill(new K(), Post);
class K { model(k: any) { k.x = []; } } class H { w: Map<any, any> = new Map(); } (a ? new H() : make()).w.fill(new K(), Post);
class K { model(k: any) { k.x = []; } } const w: Map<string, Map<any, any>> = new Map(); for (const [m] of w.entries()) (m as any).fill(new K(), Post);
class K { model(k: any) { k.x = []; } } async function g(): Promise<any> { return make(); } (await g()).fill(new K(), Post);
class K { model(k: any) { k.x = []; } } class R { entries(): [string, App][] { return make(); } } const r = new R(); for (const [, m] of r.entries()) m.fill(new K(), Post);
type Lazy<T> = T | null; const s: Lazy<App> = make(); s!.f(Post);
const m: Map<string, App[]> = new Map(); m.set("a", [make()]); m.get("a")![0].f(Post);
const m: Map<string, Logs[]> = new Map(); m.set("a", [new S() as any]); m.get("a")![0].f(Post);
const o: { all: App[] } = { all: [] }; o.all.push(make()); o.all[0].f(Post);
const m = new Map<any, Logs[]>(); m.set([make()], []); for (const [l] of m) l[0].f(Post);
type Lazy<T> = T | S; const s: Lazy<Logs> = make(); s.f(Post);
type W<T> = S; const s: W<Logs> = make(); s.f(Post);
type P<T> = T | Logs; const s: P<any> = make(); s.f(Post);
type In<T> = T | null; type Out<T> = In<T> | S; const s: Out<Logs> = make(); s.f(Post);
type L = Logs | { f(k: any): void }; const s: L = make(); s.f(Post);
const m: Map<string, { all: App[] }> = new Map(); m.set("a", { all: [make()] }); m.get("a")!.all[0].f(Post);
type A<T> = keyof T; const s: A<Logs> = make(); s.f(Post);
type A = readonly App[] | null; const l: A = make(); l![0].f(Post);
interface I { f(k: any): void } type L = Logs | I; const s: L = make(); s.f(Post);
interface I { f(k: any): void } type L = Logs | I; (make() as L).f(Post);
interface I { f(k: any): void } type L = Logs | I; class H { s: L = make(); go() { this.s.f(Post); } } new H().go();
interface I { f(k: any): void } type L = Logs | I; function go(s: L) { s.f(Post); } go(make());
type L = Logs | Other; const s: L = make(); s.f(Post);
interface I { f(k: any): void } type P<T> = T | I; const s: P<Logs> = make(); s.f(Post);
interface I { f(k: any): void } const s: Logs | I = make(); s.f(Post);
interface I { f(k: any): void } function go(s: Logs | I) { s.f(Post); } go(make());
interface I { f(k: any): void } type L = Logs | I; const s: L = new S(); s.f(Post);
interface I { f(k: any): void } type L = Logs | I; export function go(s: L) { s.f(Post); }
type P<T> = T | { f(k: any): void }; const s: P<Logs> = make(); s.f(Post);
type W<T> = any; const s: W<Logs> = make(); s.f(Post);
type P<T> = T | Logs; const s: P<Logs | any> = make(); s.f(Post);
type Q<T> = Promise<T>; async function g(): Q<App> { return make(); } (await g()).f(Post);
type A<T> = T[]; const l: A<App> = make(); l[0].f(Post);`;
    test.each(linkedForms.split(/ ## |\n/))("%s in a linked file writes to one model", (write) => {
      expectOnlyPost(linkedApp(write, ""));
    });

    const classes = `class A { constructor(public k: any) {} f() { this.k.x = []; } g() { log(this.k); } }
class I { k: any; add(l: any) { this.k = l; } get() { return this.k; } fill() { this.k.push("a"); } }
class C { static K: any = C; f(k: any) { k.x = []; } }
class Z { f(k: any) {} run(k: any) { this.f(k); } }\n`;
    test.each([
      ["a controller", `export class P extends Z { index() { this.g(Post); } g(k) { k.x = []; } }`],
      ["a slot filled later", `const o: any = { s: null };\no.s = new A(Post);\no.s.f();`],
      [
        "an unread parent",
        `const { P }: any = { P: Z };\nclass Y extends P { f(k: any) { k.x = []; } }\nnew Y().run(Post);`,
      ],
      ["its own class", `C.K = new C.K();\nC.K.f(Post);`],
      ["a kept model", `new A(Post).f();`],
      ["a kept model and a computed name", `const a: any = new A(Post);\na[name]();`],
      ["a kept list", `const i = new I();\ni.add(Post.x);\ni.fill();`],
      [
        "a package's base class",
        `import { Job } from "pkg";\nclass J extends Job { constructor(private k: any) { super(); } perform() { this.k.x = []; } }\nnew J(Post).enqueue();`,
      ],
      [
        "a method JSON calls",
        `class J { constructor(private k: any) {} toJSON() { this.k.x = []; } }\nJSON.stringify([new J(Post)]);`,
      ],
      [
        "a class the framework loads",
        `class B { index() { this.reset(Post); } reset(k: any) {} }\nexport class PostsController extends B { reset(k: any) { k.x = []; } }`,
      ],
    ])("follows an instance through %s in one file", (_, write) => {
      expectOnlyPost({ ...listed, "config/time.ts": both + x(`${classes}${write}\nlog(User);\n`) });
    });

    const handed = `class D { @app() k: any; constructor(k: any) { this.k = k; } f() { this.k.x = []; } } new D(Post);
class S { constructor(private k: any) { app.use(this); } f() { this.k.x = []; } } new S(Post);
class D { constructor(private k: any) {} f(@app() z: any) { this.k.x = []; } } new D(Post);
class S extends A { constructor(k: any) { super(k); app.use(new.target); } } new S(Post);
class G extends F { reg() { app.use(this.constructor); } } G.add(Post.x); new G().reg();
class H extends O { a: Runs | null = null; go() { this.a.f(); } } new H({ a: $ }).go();
class D { constructor(@app() private k: any) {} f() { this.k.x = []; } } new D(Post);
class D { constructor(private k: any) {} @app() f() { this.k.x = []; } } new D(Post);
@app class D { constructor(private k: any) {} f() { this.k.x = []; } } new D(Post); ## app.use([$]);
class L { constructor(private o: any) {} go() { app.use(this.o); } } new L($); ## queue.set("/", $);
class H extends O { a = null; go() { this.a.f(); } } new H({ a: $ }).go(); ## app.use(new Set([$]));
class H extends O { a: Runs; go() { this.a.f(); } } new H({ a: $ }).go(); ## app.get("/", () => $);
namespace N { export namespace M { export const z = $; } } app.use(N.M); ## $.me().then(app.use);
namespace N { export class I extends F {} } N.I.add(Post.x); app.use(N); ## [$].forEach(app.use);
namespace N { export class I extends A {} } app.use(N); new N.I(Post); ## F.add(Post.x); app.use(F);
const a = $; function go({ f }: any, b: any) { f.call(b); } go(a, a); ## r.use(Post); new Runner(r);
class M extends Runner {} class L extends M {} new L(r.use(Post)); ## let a: any; a = $; app.use(a);
const o: any = { a: null }; Object.assign(o, { a: $ }); o.a.f(); ## $.me().then((z) => app.use(z));
class D extends F { @app() static h() {} } D.add(Post.x); ## Object.assign(app.locals, { svc: $ });
class L { constructor(o: any) { app.use(o); } } new L($); ## Object.assign(new T(Post), { w: 1 });
function reg(...os: any[]) { app.use(os[0]); } reg($); ## [new T(Post)].forEach(({ v }) => log(v));
namespace N { export const z = $; } app.use({ ...N }); ## class L extends Runner {} new L($).go();
async function mk() { return $; } app.use(await mk()); ## const o = { ...new W(Post) }; o.f();
Object.values(new W(Post)).forEach((z: any) => z()); ## function reg(o: any) { app.use(o); } reg($);
function go({ v }: any) { log(v); } go(new T(Post)); ## class H { a = $; go() { app.use(this.a); } }
namespace N.M { export const z = $; } app.use(N); ## namespace N { export const z = $; } app.use(N);
class D extends A { @app() h() {} } new D(Post); ## class H { mk() { return $; } } app.use(new H());
const a = $; const opts = { a }; app.use(opts); ## const l: any[] = []; l.push($); app.use(l);
[$].toSorted((a, b) => app.use(a)); ## Array.from([$], (a) => app.use(a)); ## app.use(r.use(Post));
const a = c ? $ : null; app.use(a); ## const mk = () => $; app.use(mk()); ## new Runner($).go();
Object.assign(app, { svc: $ }); ## F.add(Post); app.use({ F }); ## Array.from([$], app.use);
app.use({ a: $ }); ## (log(1), $).f(); ## queue.push($); ## app.svc = $;`;
    const forms = handed.replaceAll("$", "new A(Post)").split(/ ## |\n/);
    test.each(forms)("%s may run the write that an instance keeps", (write) => {
      const kept = `import { app, Runner, queue } from "pkg";
class A { constructor(public k: any) {} f() { this.k.x = []; } async me() { return this; } }
class R { m: any; use(k: any) { this.m = k; return this; } reset() { this.m.x = []; } }
class F { static k: any; static add(l: any) { this.k = l; } static g() { this.k.push("a"); this.k.x = []; } }
class T { constructor(private k: any) {} get v() { this.k.x = []; return 1; } set w(z: any) { this.k.x = []; } }
class W { constructor(private k: any) {} f = () => { this.k.x = []; }; }
class O { constructor(o: any) { Object.assign(this, o); } }
interface Runs { f(k?: any): void }\nconst r = new R();\n`;
      expectOnlyPost({ ...listed, "config/time.ts": both + x(`${kept}${write}\nlog(User);\n`) });
    });

    test.each([
      'import { r } from "./time.js";\napp.use(r);',
      'import * as t from "./time.js";\napp.use(t);',
      'app.use(await import("./time.js"));',
      'app.use(require("./time.js"));',
      "app.use(await import(f));",
      'import * as d from "./time.js";\napp.use(d);',
      'app.use(import.meta.glob("./*.ts", { eager: true }));',
      'import { t } from "./all.js";\napp.use(t);',
      'import { Ns } from "./time.js";\napp.use(Ns);',
      'import { Ns } from "./time.js";\napp.use(Ns.z);',
    ])("%s in a third file may run the write that an instance keeps", (third) => {
      const made = third.includes("Ns") ? "namespace Ns { export const z" : "const r";
      const write = `export ${made} = new Resets().use(Post);${third.includes("Ns") ? " }" : ""}`;
      const isDefault = third.includes("as d ");
      const app = linkedApp(isDefault ? "export default new Resets().use(Post);" : write, "");
      const all = third.includes("all.js") ? 'export * as t from "./time.js";\n' : "export {};\n";
      const z = `import { app } from "pkg";\n${third}\n`;
      expectOnlyPost({ ...app, "config/all.ts": all, "config/z.ts": z });
    });

    test.each([
      'import { r } from "#config/time.js";\napp.use(r);',
      'import * as t from "#config/time.js";\napp.use(t);',
      'import { r } from "#time";\napp.use(r);',
      'import { Fills } from "#config/resets.js";\napp.use(Fills);',
    ])("%s through a package's imports may run the write", (third) => {
      const isStatic = third.includes("Fills");
      const write = isStatic ? "Fills.add(Post.x);" : "export const r = new Resets().use(Post);";
      const imports = {
        "#config/*.js": "./config/*.ts",
        "#time": { import: "./config/time.ts" },
      };
      expectOnlyPost({
        ...linkedApp(write, ""),
        "package.json": JSON.stringify({ name: "app", type: "module", imports }),
        "config/z.ts": `import { app } from "pkg";\n${third}\n`,
      });
    });

    test.each([
      ["a kept model", `new A(Post);`],
      ["a kept model a method reads", `new A(Post).g();`],
      ["a kept model in a namespace", `namespace N { export const z = new A(Post); }\nN.z.g();`],
      ["a kept list a method reads", `const i = new I();\ni.add(Post.x);\ni.get().join();`],
    ])("%s in one file that nothing changes leaves the column exact", (_, write) => {
      const app = { ...listed, "config/time.ts": both + x(`${classes}${write}\n`) };
      expect(readers(app, "post", SENT_AT)).toEqual([TWZ, TWZ]);
    });

    test.each<[string, string, string?]>([
      ["a third file", `keeps(Post.x);`, `keptList().join();`],
      ["an exported instance", `store.add(Post.x);\nstore.rd();`],
      ["an override", `new D().f(Post);`],
      ["an heir nothing makes", `new Root().run(Post);`],
      ["a class extending its method's this", `Outer.build();`],
      ["an override of a held model", `new HeldD(Post).f();`],
      ["another object's method", `new Ro(Post).f();\nconst o: any = { g() {} };\no.g();`],
      ["a variable index", `new Ro(Post).f();\nlog(list[i]);`],
      ["a class static", `K.set(Post.x);`, `K.get().join();`],
      ["the base of an overriding class", `Dp.a(Post);`],
      ["a module's values", `for (const k of Object.values(ms) as any) k.x.join();`],
      ["other arguments", `const b: any = {};\nsecond(Post.x, 1, b);\nb.l.push(1);`],
      ["a method that keeps a model", `const r = new Resets();\nr.use(Post);`],
      ["a setter that keeps a model", `const r = new Resets();\nr.model = Post;\nr.show();`],
      ["a fluent method that keeps a model", `new Resets().use(Post).show();`],
      [
        "another object's property written in a third file",
        `const o = { s: new Logs() };\no.s.f(Post);`,
        `const q: any = {};\nq.s = new S();`,
      ],
      [
        "another class's field written later",
        `class H { s: any = new Logs(); go() { this.s.f(Post); } }\nnew H().go();\nclass Q { s: any; }\nconst q = new Q();\nq.s = new S();`,
      ],
      [
        "a destructured, listed or mapped instance",
        `const { b } = { b: new Logs() };\nb.f(Post);\n[new Logs()].forEach((s) => s.f(Post));\nnew Map([[1, new Logs()]]).get(1)!.f(Post);\nconst [c] = [new Logs(), new S()];\nc.f(Post);`,
      ],
      ["another object assigned", `${logs}Object.assign({}, { s: new S() });\no.s.f(Post);`],
      ["another property assigned", `${logs}Object.assign(o, { t: new S() });\no.s.f(Post);`],
      ["a const assigned", `const d = { a: 1 };\n${logs}Object.assign(o, d);\no.s.f(Post);`],
      ["a typed parameter assigned", `new Opts({ n: 1 }).go(Post);`],
      ["new this", `CallReads.call(Post);\nReads.call(Post);\nWrites.call({});`],
      ["a module's keys", `for (const n of Object.keys(ms)) (ms as any)[n].x.join();`],
      ["a static field nothing changes", `Fills.add(Post.x);`],
      ...`${hidden}\n${typed}`
        .split(/ ## |\n/)
        .map((form) => form.replace("new S()", "new Logs()").replace("N.clear", "N.logs"))
        .map((form) => form.replace("c: S ", "c: Logs "))
        .map((form): [string, string] => [form, form]),
      ["a value that always wins", `const o = { ...opts, s: new Logs() };\no.s.f(Post);`],
      ["an angle bracket cast", `${logs}(<any>o).s = new Logs();\no.s.f(Post);`],
      ["another list's item", `${items}const m: any[] = [];\nm[0] = new S();\nl[0].f(Post);`],
      [
        "another list's splice",
        `${items}const m: any[] = [];\nm.splice(0, 1, new S());\nl[0].f(Post);`,
      ],
      [
        "an unrelated class's field",
        `class P { s: any = new Logs(); go() { this.s.f(Post); } }\nclass Q { s = new S(); }\nnew Q();\nnew P().go();`,
      ],
      [
        "a Map",
        `class K { model(k: any) { k.x = []; } }\nconst w = new Map();\nw.set(new K(), Post);`,
      ],
      [
        "a WeakMap",
        `class K { model(k: any) { k.x = []; } }\nconst w = new WeakMap();\nw.set(new K(), Post);`,
      ],
      [
        "a typed Map",
        `class K { model(k: any) { k.x = []; } }\nconst w: Map<any, any> = new Map();\nw.set(new K(), Post);`,
      ],
      [
        "a typed Map from a call",
        `class K { model(k: any) { k.x = []; } }\nconst w: Map<any, any> = make();\nw.set(new K(), Post);`,
      ],
      [
        "a typed Map field",
        `class K { model(k: any) { k.x = []; } }\nclass R { private m: Map<any, any> = new Map(); add() { this.m.set(new K(), Post); } }\nnew R().add();`,
      ],
      [
        "a typed Map parameter",
        `class K { model(k: any) { k.x = []; } }\nexport function add(m: Map<any, any>) { m.set(new K(), Post); }`,
      ],
      [
        "a typed Set",
        `class K { model(k: any) { k.x = []; } }\nconst w: Set<any> = new Set();\n(w as any).add(new K(), Post);`,
      ],
      [
        "an Array type",
        `class K { model(k: any) { k.x = []; } }\nconst w: Array<any> = [];\nw.push(new K(), Post);`,
      ],
      [
        "an Array object",
        `class K { model(k: any) { k.x = []; } }\nconst w = new Array();\nw.push(new K(), Post);`,
      ],
      [
        "an array made from a list",
        `class K { model(k: any) { k.x = []; } }\nconst w = Array.from([1]) as any[];\nw.push(new K(), Post);`,
      ],
      [
        "a Map in a Map",
        `class K { model(k: any) { k.x = []; } }\nconst w: Map<string, Map<any, any>> = new Map();\nw.get("a")!.set(new K(), Post);`,
      ],
      [
        "a Map in a made Map",
        `class K { model(k: any) { k.x = []; } }\nconst w = new Map<string, Map<any, any>>();\nw.get("a")!.set(new K(), Post);`,
      ],
      [
        "an Array in a list field",
        `class K { model(k: any) { k.x = []; } }\nclass R { w: Array<any>[] = []; go() { this.w[0].push(new K(), Post); } }\nnew R().go();`,
      ],
      [
        "a Map in an object type",
        `class K { model(k: any) { k.x = []; } }\nconst o: { w: Map<any, any> } = { w: new Map() };\no.w.set(new K(), Post);`,
      ],
      [
        "a Map in an interface",
        `class K { model(k: any) { k.x = []; } }\ninterface O { w: Map<any, any> }\nconst o: O = { w: new Map() };\no.w.set(new K(), Post);`,
      ],
      ["a typed local of an unread call", "const s: Logs = make();\ns.f(Post);"],
      [
        "a static Map of Maps",
        `class K { model(k: any) { k.x = []; } }\nclass R { static w: Map<string, Map<any, any>> = new Map(); static go() { this.w.get("a")!.set(new K(), Post); } }\nR.go();`,
      ],
      [
        "a Map in an object-typed field",
        `class K { model(k: any) { k.x = []; } }\nclass R { o: { w: Map<any, any> } = { w: new Map() }; go() { this.o.w.set(new K(), Post); } }\nnew R().go();`,
      ],
      [
        "a Map in an aliased type",
        `class K { model(k: any) { k.x = []; } }\ntype O = { w: Map<any, any> };\nconst o: O = { w: new Map() };\no.w.set(new K(), Post);`,
      ],
      [
        "an inherited Map member",
        `class K { model(k: any) { k.x = []; } }\ninterface B { w: Map<any, any> }\ninterface O extends B {}\nconst o: O = { w: new Map() };\no.w.set(new K(), Post);`,
      ],
      [
        "a Map in a Record",
        `class K { model(k: any) { k.x = []; } }\nconst r: Record<string, Map<any, any>> = {};\nr.a.set(new K(), Post);`,
      ],
      [
        "a Map under an index signature",
        `class K { model(k: any) { k.x = []; } }\nconst r: { [k: string]: Map<any, any> } = {};\nr[k].set(new K(), Post);`,
      ],
      [
        "a Map in a tuple",
        `class K { model(k: any) { k.x = []; } }\nconst t: [Map<any, any>, number] = [new Map(), 1];\nt[0].set(new K(), Post);`,
      ],
      [
        "a Map given to a callback",
        `class K { model(k: any) { k.x = []; } }\nconst w: Map<string, Map<any, any>> = new Map();\nw.forEach((m) => m.set(new K(), Post));`,
      ],
      [
        "a Map of an entry",
        `class K { model(k: any) { k.x = []; } }\nconst w: Map<string, Map<any, any>> = new Map();\nfor (const [, m] of w) m.set(new K(), Post);`,
      ],
      [
        "a Map or a new one",
        `class K { model(k: any) { k.x = []; } }\nconst w: Map<string, Map<any, any>> = new Map();\n(w.get("a") ?? new Map()).set(new K(), Post);`,
      ],
      [
        "a destructured Map",
        `class K { model(k: any) { k.x = []; } }\nexport function go({ w }: { w: Map<any, any> }) { w.set(new K(), Post); }`,
      ],
      [
        "a returned Map",
        `class K { model(k: any) { k.x = []; } }\nfunction g(): Map<any, any> { return make(); }\ng().set(new K(), Post);`,
      ],
      [
        "a typed field set to an unread call",
        "class H { s!: Logs; constructor() { this.s = make(); } go() { this.s.f(Post); } }\nnew H().go();",
      ],
      ["a cast of an unread call", "(make() as Logs).f(Post);"],
      ["a typed return of an unread call", "function g(): Logs { return make(); }\ng().f(Post);"],
      [
        "an unmade heir",
        "class P { s: any = new Logs(); go() { this.s.f(Post); } }\nclass Q extends P { s = new S(); }\nclass Z extends Q {}\nnew P().go();",
      ],
      [
        "a field of a typed local",
        "class H { s = new Logs(); } const h: H = new H(); h.s.f(Post);",
      ],
      [
        "a field of a typed field",
        "class H { s = new Logs(); } class J { h: H = new H(); go() { this.h.s.f(Post); } } new J().go();",
      ],
      [
        "a field of a typed return",
        "class H { s = new Logs(); } function g(): H { return new H(); } g().s.f(Post);",
      ],
      [
        "two fields of one holder",
        "class H { a = new Logs(); b = new Logs(); } const h = new H(); (h.a ?? h.b).f(Post);",
      ],
      ["a model beside an instance that reads", `app.fill(new Logs(), Post);`],
      [
        "an instance typed by an interface",
        `interface I { f(k: any): void } const s: I = new Logs(); s.f(Post);`,
      ],
      [
        "an instance cast to an interface",
        `interface I { f(k: any): void } (new Logs() as I).f(Post);`,
      ],
      [
        "a field typed by an interface",
        `interface I { f(k: any): void } class H { s: I = new Logs(); go() { this.s.f(Post); } } new H().go();`,
      ],
      [
        "an instance typed by a class's alias",
        `type L = Logs; const s: L = new Logs(); s.f(Post);`,
      ],
      ["an unread call typed by a class's alias", `type L = Logs; const s: L = make(); s.f(Post);`],
      ["an instance returned as any", `function g(): any { return new Logs(); } g().f(Post);`],
      [
        "an instance returned as this",
        `class B { m(): this { return this; } f(k: any) { log(k); } } new B().m().f(Post);`,
      ],
      [
        "an unread item of a typed list",
        `const l: Logs[] = []; l.push(make()); for (const s of l) s.f(Post);`,
      ],
      [
        "an unread item of a typed list field",
        `class H { l: Logs[] = []; go() { this.l.push(make()); this.l[0].f(Post); } } new H().go();`,
      ],
      [
        "an unread item of a typed Map",
        `const m: Map<string, Logs> = new Map(); m.set("a", make()); m.get("a")!.f(Post);`,
      ],
      [
        "an unread item of a typed Map field",
        `class H { m: Map<string, Logs> = new Map(); go() { this.m.set("a", make()); this.m.get("a")!.f(Post); } } new H().go();`,
      ],
      [
        "an awaited Map",
        `class K { model(k: any) { k.x = []; } } async function g(): Promise<Map<any, any>> { return make(); } (await g()).set(new K(), Post);`,
      ],
      [
        "a Map's entries",
        `class K { model(k: any) { k.x = []; } } const w: Map<string, Map<any, any>> = new Map(); for (const [, m] of w.entries()) m.set(new K(), Post);`,
      ],
      [
        "a Map taken from this",
        `class K { model(k: any) { k.x = []; } } class H { w: Map<string, Map<any, any>> = new Map(); go() { const { w } = this; w.get("a")!.set(new K(), Post); } } new H().go();`,
      ],
      [
        "an unread item of a made Map",
        `const m = new Map<string, Logs>(); m.set("a", make()); m.get("a")!.f(Post);`,
      ],
      [
        "an unread item of a list assigned later",
        `class H { l: Logs[]; constructor() { this.l = []; } go() { this.l.push(make()); this.l[0].f(Post); } } new H().go();`,
      ],
      [
        "a Map awaited into a local",
        `class K { model(k: any) { k.x = []; } } async function g(): Promise<Map<any, any>> { return make(); } const w = await g(); w.set(new K(), Post);`,
      ],
      [
        "a Map a list's entries give",
        `class K { model(k: any) { k.x = []; } } const l: Map<any, any>[] = []; for (const [, m] of l.entries()) m.set(new K(), Post);`,
      ],
      [
        "an instance passed to an interface",
        `interface I { f(k: any): void } function go(s: I) { s.f(Post); } go(new Logs());`,
      ],
      [
        "a method named entries",
        `class K { model(k: any) { k.x = []; } } class R { entries(): [string, Map<any, any>][] { return make(); } } const r = new R(); for (const [, m] of r.entries()) m.set(new K(), Post);`,
      ],
      [
        "the first of a method named entries",
        `class K { model(k: any) { k.x = []; } } class R { entries(): [Map<any, any>, string][] { return make(); } } const r = new R(); for (const [m] of r.entries()) m.set(new K(), Post);`,
      ],
      [
        "a generic alias of a class",
        `type Lazy<T> = T | null; const s: Lazy<Logs> = make(); s!.f(Post);`,
      ],
      [
        "an unread item of a list in a typed Map",
        `const m: Map<string, Logs[]> = new Map(); m.set("a", [make()]); m.get("a")![0].f(Post);`,
      ],
      [
        "an unread item of a list in a typed object",
        `const o: { all: Logs[] } = { all: [] }; o.all.push(make()); o.all[0].f(Post);`,
      ],
      [
        "an unread item of a list in a typed list",
        `const l: Logs[][] = [[]]; l[0].push(make()); l[0][0].f(Post);`,
      ],
      [
        "an interface's list an unread call takes",
        `interface I { f(k: any): void } const l: I[] = [new Logs()]; wire(l); l[0].f(Post);`,
      ],
      [
        "a generic alias of a generic alias",
        `type In<T> = T | null; type Out<T> = In<T>; const s: Out<Logs> = make(); s!.f(Post);`,
      ],
      [
        "an alias of a generic alias",
        `type In<T> = T | null; type L = In<Logs>; const s: L = make(); s!.f(Post);`,
      ],
      [
        "an unread item of a list in an object in a typed Map",
        `const m: Map<string, { all: Logs[] }> = new Map(); m.set("a", { all: [make()] }); m.get("a")!.all[0].f(Post);`,
      ],
      [
        "an instance typed by an alias of a class and an interface",
        `interface I { f(k: any): void } type L = Logs | I; const s: L = new Logs(); s.f(Post);`,
      ],
      [
        "an instance cast to an alias of a class and an interface",
        `interface I { f(k: any): void } type L = Logs | I; (new Logs() as L).f(Post);`,
      ],
      [
        "a field typed by an alias of a class and an interface",
        `interface I { f(k: any): void } type L = Logs | I; class H { s: L = new Logs(); go() { this.s.f(Post); } } new H().go();`,
      ],
      [
        "an instance passed to an alias of a class and an interface",
        `interface I { f(k: any): void } type L = Logs | I; function go(s: L) { s.f(Post); } go(new Logs());`,
      ],
      [
        "an instance typed by an alias of a class and an unread type",
        `type L = Logs | Other; const s: L = new Logs(); s.f(Post);`,
      ],
      [
        "an instance typed by a generic alias of an interface",
        `interface I { f(k: any): void } type P<T> = T | I; const s: P<Logs> = new Logs(); s.f(Post);`,
      ],
      [
        "an instance typed by a class or an interface",
        `interface I { f(k: any): void } const s: Logs | I = new Logs(); s.f(Post);`,
      ],
      [
        "an instance passed to a class or an interface",
        `interface I { f(k: any): void } function go(s: Logs | I) { s.f(Post); } go(new Logs());`,
      ],
      ["a generic alias of a list", `type A<T> = T[]; const l: A<Logs> = make(); l[0].f(Post);`],
      [
        "a generic alias of a readonly list",
        `type A<T> = readonly T[]; const l: A<Logs> = make(); l[0].f(Post);`,
      ],
      [
        "a generic alias of a promise",
        `type Q<T> = Promise<T>; async function g(): Q<Logs> { return make(); } (await g()).f(Post);`,
      ],
      [
        "a generic alias of a Map",
        `type M<T> = Map<string, T>; const m: M<Logs> = make(); m.get("a")!.f(Post);`,
      ],
      [
        "a generic alias of an object",
        `type B<T> = { v: T }; const b: B<Logs> = { v: new Logs() }; b.v.f(Post);`,
      ],
      [
        "an alias that names itself",
        `type N<T> = Promise<T | N<T>>; const s: Logs | N<Logs> = new Logs(); s.f(Post);`,
      ],
      [
        "a generic alias of a nullable readonly list",
        `type A<T> = readonly T[] | null; const l: A<Logs> = [new Logs()]; l![0].f(Post);`,
      ],
      [
        "an alias of a nullable readonly list",
        `type A = readonly Logs[] | null; const l: A = [new Logs()]; l![0].f(Post);`,
      ],
      [
        "a nullable readonly list in a typed Map",
        `const m: Map<string, readonly Logs[] | null> = new Map(); m.get("a")![0].f(Post);`,
      ],
      [
        "an awaited nullable readonly list",
        `async function g(): Promise<readonly Logs[] | undefined> { return make(); } (await g())![0].f(Post);`,
      ],
      ["a static field a third file reads", `Fills.add(Post.x);`, `Fills.get().join();`],
    ])("%s in a linked file that only reads changes no column", (_, write, third = "") => {
      expect(readers(linkedApp(write, third), "post", SENT_AT)).toEqual([TWZ, TWZ]);
    });

    test.each([
      ["a default", `export function f(a: any, k: any = a) { k.x = []; }`],
      ["recursion", `export function f(ARGS) { k.x = []; if (a) f(null, a); }`],
      [
        "a static method",
        `export function f(ARGS) { k.x = []; if (a) H.go(a); }\nclass H { static go(b: any) { f(null, b); } }`,
      ],
      [
        "an assigned name",
        `let h: any;\nexport function f(ARGS) { k.x = []; if (a) h(null, a); }\nh = f;`,
      ],
      [
        "an object's method",
        `const h: any = {};\nexport function f(ARGS) { k.x = []; if (a) h.go(null, a); }\nh.go = f;`,
      ],
      ["array destructuring", `export function f(ARGS) { [k] = [a]; k.x = []; }`],
      ["object destructuring", `export function f(ARGS) { ({ k } = { k: a }); k.x = []; }`],
      ["renamed destructuring", `export function f(ARGS) { ({ b: k } = { b: a }); k.x = []; }`],
      [
        "mutual recursion",
        `export function f(ARGS) { k.x = []; if (a) g(a); }\nfunction g(b: any) { f(null, b); }`,
      ],
    ])("follows an argument that reaches the written parameter through %s", (_, f) => {
      const app = {
        ...models('\n  static x = ["a"];\n', '\n  static x = ["a"];\n'),
        "config/f.ts": x(`${f.replace("ARGS", "a: any, k: any")}\n`),
        "config/time.ts": `${both}import { f } from "./f.js";\nf(User${f.includes("k: any = a") ? "" : ", Post"});\nlog(Post);\n`,
      };
      expect(readers(app, "user", SENT_AT)).toEqual(either);
    });

    test("a loaded module's model is the one its file defines", () => {
      const app = {
        ...models('\n  static x = ["a"];\n'),
        "app/models/admin/post.ts": x(
          model("Post", '\n  static x = ["a"];\n').replace("./", "../"),
        ),
        "config/time.ts": x(
          `const m = await import("../app/models/admin/post.js");\nm.Post.x = [];\n`,
        ),
      };
      expect(readers(app, "post", SENT_AT)).toEqual([TWZ, TWZ]);
      expect(readers(app, "admin/post", SENT_AT)).toEqual(either);
    });

    test.each([
      ["a function that reads", `import { read } from "./f.js";\nread(Post.x);`],
      ["a changed other argument", `import { copy } from "./f.js";\ncopy(Post.x, []);`],
      ["other attributes", `import { attrs } from "./f.js";\nObject.assign(Post, attrs);`],
      ["a copy", `Object.assign([], Post.x);\n[].push.apply([], [...Post.x]);`],
      ["another key", `Reflect.set(Post, "tableName", "posts");\nconst K = "y";\nPost[K] = [];`],
      ["an instance", `(k: Post & Foo) => { k.x = []; };`],
      ["a static method that reads", `import { Lists } from "./f.js";\nLists.read(Post.x);`],
      ["a static method's call", `import { Lists } from "./f.js";\nLists.calls(Post.x);`],
      ["a static method's local", `import { Lists } from "./f.js";\nLists.holds(Post.x);`],
      ["a shadowing parameter", `function f(Post: any) { Post.x = []; }`],
      [
        "a shadowed namespace",
        `import * as ms from "../app/models/post.js";\nfunction f(ms: any) { ms.Post.x = []; }`,
      ],
      [
        "an unpassed module",
        `import * as ms from "../app/models/post.js";\n(m: any) => { m.Post.x = []; };`,
      ],
      ["a method an heir overrides", `import { W } from "./c.js";\nW.run(Post);`],
      [
        "a package's attributes on a passed object",
        `import { attrs } from "engine";\nfunction f(o: any) { Object.assign(o, attrs); log(Post); }\nf({});`,
      ],
      ["aliased attributes", `import { attrs } from "@app/f.js";\nObject.assign(Post, attrs);`],
      ["a member of a parameter", `function f(c: any) { c.Post.x = []; }`],
      [
        "a package's attributes on a parameter",
        `import { opts } from "engine";\nfunction f(o: any) { Object.assign(o, opts); log(Post); }`,
      ],
      [
        "a package's attributes on an object",
        `import { pick } from "engine";\nconst o = {};\nObject.assign(o, pick(Post.tableName));`,
      ],
      [
        "an aliased path's attributes",
        `import { opts } from "@/lib/opts";\nObject.assign(Post, opts);`,
      ],
      ["a shadowing key", `function f({ Post }: { Post: { x: string[] } }) { Post.x = []; }`],
      ["a shadowing local's key", `{ const { Post } = { Post: { x: ["a"] } }; Post.x = []; }`],
      ["a shadowing module", `import * as m from "./f.js";\nfunction f(m: R) { m.Post.x = []; }`],
      ["a shadowing const", `{ const Post: any = {}; Post.x = []; }`],
      ["a shadow beside an await", `{ const { Post } = { Post: await build() }; Post.x = []; }`],
      [
        "a shadow held beside an await",
        `{ const reg = { Post: { x: ["a"] }, m: await load() }; const { Post } = reg; Post.x = []; }`,
      ],
      [
        "a shadow beside a callback's await",
        `const reg = items.map(async (i) => { await i; });\nreg.forEach(({ Post }) => { Post.x = []; });`,
      ],
      [
        "an object holding a loaded module",
        `{ let reg; reg = { Post: { x: ["a"] } }; reg.m = await load(); const { Post } = reg; Post.x = []; }`,
      ],
      [
        "a typed shadow",
        `const reg = { m: { Post: { x: ["a"] } } };\nfunction f({ Post }: typeof reg.m) { Post.x = []; }`,
      ],
      [
        "a declared promise's then",
        `declare const q: Promise<{ Post: { x: string[] } }>;\nq.then(({ Post }) => { Post.x = []; });`,
      ],
      [
        "a held object's callback",
        `const reg = [{ Post: { x: ["a"] } }];\nreg.forEach(({ Post }) => { Post.x = []; });`,
      ],
      [
        "a static method that writes no list",
        `${useStatics}Statics.logs(Post);\nStatics.second(Post, {});`,
      ],
      ["an inherited static method that reads", `${useStatics}SubStatics.read(Post.x);`],
      ["a pushed static read", `${useStatics}const o: any[] = [];\no.push(Statics.read(Post.x));`],
      [
        "a held static read",
        `${useStatics}const o: any[] = [];\nconst s = Statics.read(Post.x);\no.push(s);`,
      ],
      [
        "a pushed read",
        `${useStatics}const o: any[] = [];\nconst s = read(Post.x);\no.push(s, read(Post.x));`,
      ],
      ["a pushed chosen read", `${useStatics}const o: any[] = [];\no.push(names(Post.x));`],
      ["a const read from itself", `import { selfs } from "./s.js";\nselfs(Post.x);`],
      ["a passed read's result", `${useStored}sums(Post.x, b);\nb[key].push("a");`],
      ["a list a method reads", named(`store.read(Post.x);\nstore.get().push("a");`)],
      ["a copied async list", named(`(await defers(Post.x)).map(String).push("a");`)],
      ["a hole beside a read", named(`const [, l] = await defers(Post.x);\nlog(l);`)],
      ["a deferred read", named(`defers(Post.x).then((l: any) => l.join());`)],
      ["a function that counts its arguments", named(`counts(Post.x, b);\nb.l[key].push("a");`)],
      ["a value a static computes", named(`W.reads(Post.x, b);\nb[key].push("a");`)],
      ["values a function computes", named(`computes(Post.x, b);\nb[key].push("a");`)],
      ["a named class that only reads", named(`W.r(Post.x);\nW.get().push("a");`)],
      ["a passed read", `${useStored}same(Post.x, b);\nb[key].push("a");`],
      ["a pushed chain of calls", `import { v0 } from "./s.js";\nus.push(v0(Post.x));`],
      ["a pushed literal", `import { literals } from "./s.js";\nus.push(literals(Post.x));`],
      [
        "a tested static read",
        `${useStatics}const names: any[] = [];\nfor (const n of names) if (Statics.has(Post.x, n)) names.push(n);`,
      ],
      ["a var beside another's", `${useStatics}Statics.holds(Post.x);`],
      ["a taken parameter beside another's", `${useStatics}Statics.keeps({ l: Post.x });`],
    ])("%s changes no column", (_, write) => {
      const app = {
        ...models('\n  static x = ["a"];\n'),
        "config/f.ts": x(
          `export function read(l: any) { return l.join(); }\nexport class Lists { static read(l: any) { return l.join(); } static copies(l: any) { const n = [...l]; n.push("a"); } static holds(l: any) { const n = l; this.copies([]); return n.join(); } static calls(l: any) { this.add([]); l.join(); } static add(l: any) { l.push("a"); } }\nexport function copy(l: any, out: any) { for (const n of l) out.push(n); }\nexport const attrs = { recordTimestamps: false };\nexport const other = { x: ["sent_at"] };\n`,
        ),
        "node_modules/engine/package.json": '{ "types": "index.d.ts" }',
        "config/s.ts": x(statics),
        "config/c.ts": x(containers),
        "node_modules/engine/index.d.ts": x(
          "export declare const opts: { a: 1 };\nexport declare const attrs: { x: string[] };\nexport declare function pick(name: string): { a: 1 };\n",
        ),
        "config/time.ts": both + x(write) + "\n",
      };
      expect(readers(app, "post", SENT_AT)).toEqual([TWZ, TWZ]);
    });

    test.each([
      ["changes", `LIST.push("sent_at");`, `${TWZ} | ${TIME}`],
      ["renames and changes", `const l = LIST;\nl.length = 0;`, `${TWZ} | ${TIME}`],
      ["passes on and changes", `((l) => l.push("sent_at"))(LIST);`, `${TWZ} | ${TIME}`],
      ["changes through a namespace", `ls.$LIST.push("sent_at");`, `${TWZ} | ${TIME}`],
      ["takes from a namespace", `const { $LIST: l } = ls;\nl.push("a");`, `${TWZ} | ${TIME}`],
      ["reaches by key", `ls["$LIST"].push("a");`, `${TWZ} | ${TIME}`],
      ["reaches through a barrel", `lists.$LIST.push("a");`, `${TWZ} | ${TIME}`],
      ["loads", `const { $LIST } = await import(FROM);\n$LIST.push("a");`, `${TWZ} | ${TIME}`],
      ["loads whole", `const l = await import(FROM);\nl.$LIST.push("a");`, `${TWZ} | ${TIME}`],
      [
        "takes in a then",
        `import(FROM).then(({ $LIST }) => { $LIST.push("a"); });`,
        `${TWZ} | ${TIME}`,
      ],
      ["takes by default", `D.push("a");`, `${TWZ} | ${TIME}`],
      ["shadows", `function f(LIST: string[]) { LIST.push("a"); }`, TWZ],
      ["shadows in a block", `{ const LIST: string[] = []; LIST.push("a"); }`, TWZ],
      ["hands to a third that changes it", `export const held = { LIST };`, `${TWZ} | ${TIME}`],
      ["reads", `for (const n of LIST) log(n, LIST.length);`, TWZ],
    ])("a const list another file %s", (_, use, expected) => {
      const lists = `export const $LIST = ["a"];\nexport default ($LIST) as string[];\n`;
      const using = (from: string) =>
        `import D, { $LIST as LIST } from "${from}";\nimport * as ls from "${from}";\nimport { lists } from "./barrel.js";\n${use.replace("FROM", `"${from}"`)}\n`;
      const other = (from: string) => ({
        "config/a.ts": `import { held as h } from "./time.js";\nh.LIST.pop();\n`,
        "config/barrel.ts": `export * as lists from "${from}";\n`,
      });
      const own = models("\n  static x = $LIST;\n");
      own["app/models/post.ts"] += lists;
      const app = {
        ...own,
        ...other("../app/models/post.js"),
        "config/time.ts": using("../app/models/post.js"),
      };
      expect(readers(app, "post", SENT_AT)).toEqual([expected, expected]);

      const shared = models("\n  static x = $LIST;\n", "\n  static x = [...$LIST];\n");
      for (const file of ["post", "user"] as const)
        shared[`app/models/${file}.ts`] += `import { $LIST } from "../../config/lists.js";\n`;
      const imported = {
        ...shared,
        ...other("./lists.js"),
        "config/lists.ts": lists,
        "config/time.ts": using("./lists.js"),
      };
      expect(readers(imported, "post", SENT_AT)).toEqual([expected, expected]);
      expect(readers(imported, "user", SENT_AT)).toEqual([expected, expected]);
    });

    test("reads an imported list, and a change through one model reaches the list's other holder", () => {
      const app = models("\n  static x = LIST;\n", "\n  static x = LIST;\n");
      for (const file of ["post", "user"] as const)
        app[`app/models/${file}.ts`] += `import { LIST } from "../../config/lists.js";\n`;
      const files = { ...app, "config/lists.ts": `export const LIST = ["sent_at"];\n` };
      expect(readers(files, "post", SENT_AT)).toEqual([TIME, TIME]);
      Object.assign(files, { "config/time.ts": both + x("User.x.pop();\n") });
      expect(readers(files, "post", SENT_AT)).toEqual(either);
    });

    test.each([
      ["defineModule", "base", "defineModule({\n  [included](base) {\n", "},\n});"],
      ["Concern", "this", "{};\nextend(Accessable, Concern).included(null, function () {\n", "});"],
    ])("types what a concern's included hook declares with %s", (_, base, open, close) => {
      const params = `user: User, at: Local, by: By[], m: users.User, d: D, o: Opt, cb: (User: User) => void, i: import("pkg").User.Id, g: <User>(a: User) => User, n = 1, ...rest: Local[]`;
      const app = {
        ...models("\n  static {\n    include(this, Accessable);\n  }\n"),
        "app/models/post/ordered.ts": `export const Ordered = defineModule({\n  [included](base: typeof Base): void {\n    base.scope("ordered", function () { return this; });\n  },\n});\n`,
        "app/models/post/accessable.ts": `import type { User } from "../user.js";\nimport type * as users from "../user.js";\nimport type D from "../user.js";\nimport { Ordered } from "./ordered.js";\ninterface Local {}\nexport interface By {}\nexport default class Opt {}\nexport const Accessable = ${open}${base === "base" ? "include(base, Ordered);" : ""}\n${base}.hasMany("users", { dependent: "destroy" });\n${base}.scope("by", function (${params}) { return this; });\n${close}\n${base === "base" ? "" : "include(Accessable, Ordered);"}\n`,
      };
      app["app/models/post.ts"] =
        `import { Accessable } from "./post/accessable.js";\n${app["app/models/post.ts"]}`;
      const find = (pattern: RegExp) => readers(app, "post", pattern);
      const twice = (text: string) => [text, text];
      const proxy = 'import("@blazetrails/activerecord").AssociationProxy<User>';
      expect(find(/declare users: (.*);/)).toEqual(twice(proxy));
      expect(find(/import type { (User) } from "\.\/user\.js"/)).toEqual(twice("User"));
      expect(find(/declare static ordered: .*?\(this: __Class(.*?)\): import/)).toEqual(twice(""));
      const [user, by] = ['import("./user.js")', 'import("./post/accessable.js")'];
      expect(find(/declare static by: .*\(this: __Class, (.*)\): import/)).toEqual(
        twice(
          `user: ${user}.User, at: unknown, by: ${by}.By[], m: ${user}.User, d: ${user}.default, o: ${by}.default, cb: (User: ${user}.User) => void, i: import("pkg").User.Id, g: <User>(a: User) => User, n?: number, ...rest: unknown[]`,
        ),
      );
    });

    test("a hook's scope stays on relations beside a hand-declared static", () => {
      const body =
        "\n  declare static ordered: () => Kept;\n  static { include(this, Ordered); }\n";
      const app = {
        ...models(body),
        "app/models/ordered.ts": `export const Ordered = defineModule({\n  [included](base) {\n    base.scope("ordered", function () { return this; });\n  },\n});\n`,
      };
      app["app/models/post.ts"] += `import { Ordered } from "./ordered.js";\n`;
      const kept = "declare static ordered: () => Kept;";
      expect(readers(app, "post", /(declare static ordered: .*;)/)).toEqual([kept, kept]);
      const scope = " ordered<__Relation extends ";
      expect(readers(app, "post", /( ordered<__Relation extends )/)).toEqual([scope, scope]);
    });

    const INCLUDE = "\n  static {\n    include(this, Acc);\n  }\n";
    const concern = (hook: string, rest = "", body = INCLUDE) => {
      const acc = `import type { User } from "../user.js";\n${rest}\nexport const Acc = defineModule({\n  [included](base: typeof Base) {\n${hook}\n  },\n});\n`;
      const app = { ...models(body), "app/models/post/acc.ts": x(acc) };
      app["app/models/post.ts"] =
        `import { Acc } from "./post/acc.js";\n${app["app/models/post.ts"]}`;
      return app;
    };
    const BASE = 'import { Base } from "@blazetrails/activerecord";';

    test.each([
      ["serialize", `base.serialize("sent_at");`, "unknown"],
      ["a literal skip list", `base.x = ["sent_at"];`, TIME],
      ["a skip list that adds to its own", `base.x = [...base.x, "sent_at"];`, TIME],
      ["a skip list it may not reach", `if (c) return;\nbase.x = ["sent_at"];`, `${TWZ} | ${TIME}`],
      ["a list after a function", `const f = () => { return 1; };\nbase.x = ["sent_at"];`, TIME],
      ["a skip list it changes", `base.x = [];\nbase.x.push("sent_at");`, `${TWZ} | ${TIME}`],
    ])("types a column after %s in an included hook", (_, hook, expected) => {
      const app = concern(hook);
      expect(readers(app, "post", SENT_AT)).toEqual([expected, expected]);
      expect(readers(app, "user", SENT_AT)).toEqual([TWZ, TWZ]);
    });

    test.each([
      ["before", "include(this, Acc); OWN", "this: __Class, id: number"],
      ["after", "OWN include(this, Acc);", "this: __Class, name: string"],
    ])(
      "types the last of two scopes with the hook included %s the class's",
      (_, body, expected) => {
        const own = `this.scope("recent", function (id: number) { return this; });`;
        const app = concern(
          `base.scope("recent", function (name: string) { return this; });`,
          "",
          `\n  static { ${body.replace("OWN", own)} }\n`,
        );
        const found = readers(
          app,
          "post",
          /declare static recent: .*?\((this: __Class.*?)\): import/,
        );
        expect(
          found.map((text) => text?.replace(/__Class\w*( extends [^,]*)?/, "__Class")),
        ).toEqual([expected, expected]);
      },
    );

    test.each([
      ["before", "include(this, Acc); OWN", "ApplicationRecord"],
      ["after", "OWN include(this, Acc);", "User"],
    ])(
      "types the last of two associations with the hook included %s the class's",
      (_, body, expected) => {
        const app = concern(
          `base.hasMany("owners", { className: "User" });`,
          "",
          `\n  static { ${body.replace("OWN", `this.hasMany("owners", { className: "ApplicationRecord" });`)} }\n`,
        );
        const found = readers(app, "post", /declare owners: .*AssociationProxy<(.*)>;/);
        expect(found).toEqual([expected, expected]);
      },
    );

    test.each([
      [
        "leaves an association to the class when its superclass includes the concern",
        `extend({}, Concern);\nAcc.included(null, function () { this.belongsTo("owner", { className: "ApplicationRecord" }); })`,
        "User",
      ],
      [
        "types the association of a module's hook that a superclass has run too",
        `defineModule({ [included](base) { base.belongsTo("owner", { className: "ApplicationRecord" }); } })`,
        "ApplicationRecord",
      ],
    ])("%s", (_, acc, expected) => {
      const own = `this.belongsTo("owner", { className: "User" });`;
      const app = concern("", "", `\n  static { ${own} include(this, Acc); }\n`);
      app["app/models/post/acc.ts"] = `export const Acc = ${acc};\n`;
      app["app/models/application-record.ts"] =
        `import { Acc } from "./post/acc.js";\n${record(" static { include(this, Acc); } ")}`;
      const found = readers(app, "post", /owner\(\): (\w+) \|/);
      expect(found).toEqual([expected, expected]);
    });

    test.each([
      ["a superclass", "sent", `this.belongsTo("sent", { foreignKey: "sent_at" });`, ""],
      ["a superclass's concern", "sent", "include(this, Acc);", "sent"],
    ])("types the belongsTo of %s by the class's own table", (_, name, parent, hook) => {
      const app = concern("", "", "");
      app["app/models/post/acc.ts"] =
        `export const Acc = extend({}, Concern);\nAcc.included(null, function () { ${hook && `this.belongsTo("${hook}", { foreignKey: "sent_at" });`} });\n`;
      app["app/models/application-record.ts"] =
        `import { Acc } from "./post/acc.js";\n${record(` static { ${parent} } `)}`;
      const reader = RegExp(`get (${name})\\(\\): NonNullable<Exclude<InstanceType<typeof App`);
      expect(readers(app, "post", reader)).toEqual([name, name]);
      expect(readers(app, "application-record", / (null) \| import/)).toEqual(["null", "null"]);
    });

    test("leaves what a superclass's concern adds to the superclass", () => {
      const inherits = (hook: string, own: string, pattern: RegExp): (string | undefined)[] => {
        const app = concern("");
        app["app/models/post/acc.ts"] = x(
          `export const Acc = extend({}, Concern);\nAcc.included(null, function () { ${hook} });\n`,
        );
        app["app/models/application-record.ts"] =
          `import { Acc } from "./post/acc.js";\n${record(x(` static { include(this, Acc); ${own} } `))}`;
        return readers(app, "post", pattern);
      };
      const none = [undefined, undefined];
      const owner = (className: string) =>
        `this.belongsTo("owner", { className: "${className}" });`;
      expect(inherits(owner("ApplicationRecord"), owner("User"), /(owner)\(\):/)).toEqual(none);
      const scope = (type: string) =>
        `this.scope("recent", function (a: ${type}) { return this; });`;
      expect(inherits(scope("string"), scope("number"), /static (recent):/)).toEqual(none);
      expect(inherits(`this.x = ["sent_at"];`, "", SENT_AT)).toEqual([TIME, TIME]);
      expect(inherits(`this.x = ["sent_at"];`, "this.x = [];", SENT_AT)).toEqual([TWZ, TWZ]);
    });

    test.each([
      ["serialize", `this.serialize("sent_at");`, "unknown"],
      ["attribute", `this.attribute("sent_at", "string");`, "string"],
      ["enum", `this.enum("sent_at", { a: 0, b: 1 });`, `"a" | "b"`],
    ])("types a column by a superclass's %s", (_, call, expected) => {
      const typed = (parent: string, body: string) => {
        const app = concern("", "", body);
        app["app/models/post/acc.ts"] =
          `export const Acc = extend({}, Concern);\nAcc.included(null, function () { ${call} });\n`;
        app["app/models/application-record.ts"] =
          `import { Acc } from "./post/acc.js";\n${record(` static { ${parent} } `)}`;
        return readers(app, "post", SENT_AT);
      };
      const OWN = `\n  static { this.attribute("sent_at", "integer"); }\n`;
      expect(typed("include(this, Acc);", INCLUDE)).toEqual([expected, expected]);
      expect(typed("include(this, Acc);", "")).toEqual([expected, expected]);
      expect(typed(call, "")).toEqual([expected, expected]);
      expect(typed(call, OWN)).toEqual(["number", "number"]);
    });

    const beside = (hook: string, parent: string, body = INCLUDE) => {
      const app = concern("", "", body);
      app["app/models/post/acc.ts"] =
        `export const Acc = extend({}, Concern);\nAcc.included(null, function () { ${hook} });\n`;
      app["app/models/application-record.ts"] =
        `import { Acc } from "./post/acc.js";\n${record(` static { ${parent} } `)}`;
      return app;
    };

    test("types a superclass's aliasAttribute by the class's own column", () => {
      const alias = `this.aliasAttribute("happened", "sent_at");`;
      const HAPPENED = /get happened\(\): (.*);/;
      for (const app of [
        beside(alias, "include(this, Acc);"),
        beside(alias, "include(this, Acc);", ""),
        beside("", alias, ""),
      ])
        expect(readers(app, "post", HAPPENED)).toEqual([TWZ, TWZ]);
      const own = `\n  static { this.attribute("read", "string"); this.aliasAttribute("happened", "read"); }\n`;
      expect(readers(beside("", alias, own), "post", HAPPENED)).toEqual(["string", "string"]);
    });

    describe("over a superclass's attribute without a column", () => {
      const NICK = `this.attribute("nick", "string");`;
      test.each([
        ["aliasAttribute", `this.aliasAttribute("handle", "nick");`, "handle", "string"],
        ["enum", `this.enum("nick", { a: 0 });`, "nick", `"a"`],
        [
          "an alias of an enum",
          `this.enum("nick", { a: 0 }); this.aliasAttribute("handle", "nick");`,
          "handle",
          `"a"`,
        ],
        [
          "an alias of serialize",
          `this.serialize("nick"); this.aliasAttribute("handle", "nick");`,
          "handle",
          "unknown",
        ],
      ])("types the class's own %s", (_, own, name, expected) => {
        const reader = new RegExp(`get ${name}\\(\\): (.*);`);
        const body = (include: string) => `\n  static { ${include} ${own} }\n`;
        for (const app of [
          beside(NICK, "include(this, Acc);", body("include(this, Acc);")),
          beside(NICK, "include(this, Acc);", body("")),
          beside("", NICK, body("")),
        ])
          expect(readers(app, "post", reader)).toEqual([expected, expected]);
      });

      test.each([
        ["serialize", NICK, `this.serialize("nick");`, "nick", "unknown"],
        [
          "an enum of another type",
          `this.attribute("nick", "integer");`,
          `this.enum("nick", { a: 0 });`,
          "nick",
          `"a"`,
        ],
        ["attribute", NICK, `this.attribute("nick", "integer");`, "nick", "number"],
        [
          "an inherited alias of a retyped attribute",
          NICK + `this.aliasAttribute("handle", "nick");`,
          `this.serialize("nick");`,
          "handle",
          "unknown",
        ],
      ])("types the class's own %s over another type", (_, parent, own, name, expected) => {
        const app = beside("", parent, `\n  static { ${own} }\n`);
        const reader = new RegExp(`get ${name}\\(\\): (.*);`);
        expect(readers(app, "post", reader)).toEqual([expected, expected]);
        const ignored = /(@ts-ignore) \*\/\n {2}declare \["constructor"\]: typeof Post;/;
        expect(readers(app, "post", ignored)).toEqual(["@ts-ignore", "@ts-ignore"]);
      });

      test("keeps the superclass's reader for an inherited alias", () => {
        const parent = NICK + `this.aliasAttribute("handle", "nick");`;
        const app = beside("", parent, "\n  static {  }\n");
        expect(readers(app, "post", /get (nick|handle)\(\):/)).toEqual([undefined, undefined]);
      });

      test.each([
        ["serialize", `this.serialize("sent_at");`, "unknown"],
        ["enum", `this.enum("sent_at", { a: 0 });`, `"a"`],
      ])("types %s over a column of a concrete superclass's table", (_, own, expected) => {
        const app = {
          "app/models/application-record.ts": record(),
          "app/models/user.ts": model("User"),
          "app/models/admin.ts": `import { User } from "./user.js";\nexport class Admin extends User {\n  static { ${own} }\n}\n`,
        };
        expect(readers(app, "admin", SENT_AT)).toEqual([expected, expected]);
      });

      test.each([
        ["fewer keys", "{ a: 0, b: 1 }", "", "{ a: 0 }", `"a"`],
        ["more keys", "{ a: 0 }", "", "{ a: 0, b: 1 }", `"a" | "b"`],
        ["keys it cannot read", "{ a: 0 }", "", "KEYS", undefined],
        ["keys of an intermediate class only", "{ a: 0 }", "{ a: 0, b: 1 }", "{ b: 1 }", `"b"`],
      ])("redefines a superclass's enum with %s", (_, above, between, own, expected) => {
        const nick = (keys: string) => (keys ? `this.enum("nick", ${keys});` : "");
        const body = `\n  static { ${nick(own)} this.aliasAttribute("handle", "nick"); }\n`;
        const app = beside("", NICK + nick(above), body);
        app["app/models/post.ts"] = app["app/models/post.ts"]
          .replace(
            "export class Post extends",
            `class Mid extends ApplicationRecord { static { ${nick(between)} } }\nexport class Post extends`,
          )
          .replace("class Post extends ApplicationRecord", "class Post extends Mid");
        const reader = /class Post[^]*get nick\(\): (.*);/;
        expect(readers(app, "post", reader)).toEqual([expected, expected]);
      });

      test("types an alias of an alias that a superclass has", () => {
        const parent = NICK + `this.aliasAttribute("handle", "nick");`;
        const app = beside("", parent, `\n  static { this.aliasAttribute("tag", "handle"); }\n`);
        expect(readers(app, "post", /get tag\(\): (.*);/)).toEqual(["string", "string"]);
      });
    });

    test("leaves a superclass's alias to a member that a superclass writes", () => {
      const alias = `this.aliasAttribute("happened", "sent_at");`;
      const HAPPENED = /get (happened)\(\):/;
      const none = [undefined, undefined];
      const app = beside("", alias, "");
      const record = app["app/models/application-record.ts"];
      app["app/models/application-record.ts"] = record.replace(
        " static {",
        ` get happened(): string { return ""; } static {`,
      );
      expect(readers(app, "post", HAPPENED)).toEqual(none);
      app["app/models/application-record.ts"] = record;
      app["app/models/post.ts"] = app["app/models/post.ts"]
        .replace(
          "export class Post extends",
          "class Mid extends ApplicationRecord { declare happened: string; }\nexport class Post extends",
        )
        .replace("class Post extends ApplicationRecord", "class Post extends Mid");
      expect(readers(app, "post", HAPPENED)).toEqual(none);
    });

    const attribute = (type: string) => `this.attribute("sent_at", "${type}");`;
    const SERIALIZE = `this.serialize("sent_at");`;
    const ENUM = `this.enum("sent_at", { a: 0 });`;
    test.each([
      [
        "a concern's before the class's",
        attribute("string"),
        "include(this, Acc);" + attribute("integer"),
        "number",
      ],
      [
        "a concern's after the class's",
        attribute("string"),
        attribute("integer") + "include(this, Acc);",
        "string",
      ],
      ["two attributes", "", attribute("string") + attribute("integer"), "number"],
      ["an attribute after serialize", "", SERIALIZE + attribute("string"), "string"],
      ["serialize after an attribute", "", attribute("string") + SERIALIZE, "unknown"],
      ["an attribute after an enum", "", ENUM + attribute("string"), "string"],
      ["an enum after serialize", "", attribute("string") + SERIALIZE + ENUM, `"a"`],
    ])(
      "types a column by the last of %s, in the class and its subclass",
      (_, hook, parent, expected) => {
        const app = beside(hook, parent, "");
        for (const model of ["application-record", "post"]) {
          const found = readers(app, model, SENT_AT);
          expect([model, ...found]).toEqual([model, expected, expected]);
        }
      },
    );

    test("types a module's hook beside a superclass's concern that includes it", () => {
      const app = concern("");
      app["app/models/post/acc.ts"] =
        `export const Nested = defineModule({ [included](base) { base.belongsTo("owner", { className: "User" }); } });\n` +
        `export const Acc = extend({}, Concern);\nAcc.included(null, function () { include(this, Nested); });\n`;
      app["app/models/post.ts"] = app["app/models/post.ts"]
        .replace("{ Acc }", "{ Acc, Nested }")
        .replace(
          "include(this, Acc);",
          `this.belongsTo("owner", { className: "ApplicationRecord" }); include(this, Acc); include(this, Nested);`,
        );
      app["app/models/application-record.ts"] =
        `import { Acc } from "./post/acc.js";\n${record(" static { include(this, Acc); } ")}`;
      expect(readers(app, "post", /owner\(\): (\w+) \|/)).toEqual(["User", "User"]);
    });

    test("orders an included hook's skip list with the class's own", () => {
      const sentAt = (body: string) =>
        readers(concern(`base.x = ["sent_at"];`, "", body), "post", SENT_AT);
      expect(sentAt("\n  static { include(this, Acc); this.x = []; }\n")).toEqual([TWZ, TWZ]);
      expect(sentAt("\n  static { this.x = []; include(this, Acc); }\n")).toEqual([TIME, TIME]);
      expect(sentAt("\n  static x = []; static { include(this, Acc); }\n")).toEqual([TIME, TIME]);
      expect(sentAt('\n  static { include(this, Acc); this.x.push("a"); }\n')).toEqual(either);
    });

    test.each([
      ["a loop over the models", "for (const m of [Post, User]) include(m, Acc);"],
      ["another concern's loop", "for (const m of [Post, User]) include(m, Outer);"],
      ["a renamed include", "mix(Post, ...Object.values(accs));"],
      ["another file's list", "for (const m of mods) include(Post, m);"],
      ["import()", 'include(Post, (await import("../app/models/post/acc.js")).Acc);'],
      ["its own hook", "Acc[included](Post);"],
      ["a condition", "if (c) include(Post, Acc);"],
      ["one of two files", "include(Post, Outer);"],
    ])("keeps either time for a skip list included through %s", (_, write) => {
      const app = {
        ...concern(`base.x = ["sent_at"];`, BASE),
        ...models(),
        "app/models/post/outer.ts": `import { Acc } from "./acc.js";\nexport * as accs from "./acc.js";\nimport * as all from "./acc.js";\nexport const mods = Object.values(all);\nexport const Outer = defineModule({ [included](base: typeof Base) { include(base, Acc); } });\n`,
        "config/time.ts": `${both}${BASE}\nimport { Acc } from "../app/models/post/acc.js";\nimport * as accs from "../app/models/post/acc.js";\nimport { Outer, mods } from "../app/models/post/outer.js";\nimport { include as mix } from "@blazetrails/activesupport";\n${write}\n`,
        "config/zone.ts": x(
          `import { Post } from "../app/models/post.js";\nexport const Acb = defineModule({ [included](base) { base.x = []; } });\ninclude(Post, Acb);\n`,
        ),
      };
      expect(readers(app, "post", SENT_AT)).toEqual(either);
      expect(readers(app, "user", SENT_AT)).toEqual(either);
    });

    test.each([
      ["its class", "", TIME, TWZ],
      ["another file", "include(Post, Acc);", TIME, TWZ],
      ["two models", "include(Post, Acc);\ninclude(User, Acc);", TIME, TIME],
      ["a condition", "if (c) include(Post, Acc);", `${TWZ} | ${TIME}`, TWZ],
      ["another concern", "include(Post, Outer);", TIME, TWZ],
      ["a loop over the models", "for (const m of [Post, User]) include(m, Acc);"],
      ["a loop over the concerns", "for (const m of [Acc]) include(Post, m);"],
      ["a spread", "include(Post, ...[Acc]);"],
      ["a renamed include", "mix(Post, Acc);"],
      ["import * as", 'import * as accs from "../app/models/post/acc.js";\nlog(accs);'],
      ["export * as", 'export * as accs from "../app/models/post/acc.js";'],
      ["import()", 'mix(Post, (await import("../app/models/post/acc.js")).Acc);'],
      ["require()", 'const { Acc: A } = require("../app/models/post/acc.js");\nmix(User, A);'],
      ["a renamed createRequire()", 'import { createRequire as c } from "m";\nmix(User, c(u)(v));'],
      ["module.createRequire()", "mix(User, module.createRequire(u)(v));"],
      ["a mapped import", 'import { Acc as A } from "#acc";\nmix(User, A);'],
      ["import = require()", 'import q = require("../app/models/post/acc.js");\nmix(User, q.Acc);'],
      ["a held createRequire()", "const c = module.createRequire;\nmix(User, c(u)(v));"],
      ["a named createRequire()", 'const q = createRequire(u);\nmix(User, q("#acc").Acc);'],
      ["a chosen model", "const M = c ? Post : User;\ninclude(M, Acc);"],
      ["a held require", 'const r = require;\nmix(User, r("../app/models/post/acc.js").Acc);'],
      ["a cast require", "const r = require as any;\nmix(User, r(v).Acc);"],
      ["a passed require", "f(require);"],
      ["a require in an object", "f({ load: require });"],
      ["a shorthand require", "f({ require });"],
      ["a bound require", "const r = require.bind(null);\nmix(User, r(v).Acc);"],
      ["an ambient const", "declare const require: any;\nconst r = require;\nmix(User, r(v).Acc);"],
      ["an ambient function", "declare function require(id: string): any;\nf(require);"],
      ["a module's require", 'include(Post, Acc);\nimport { require as r } from "x";', TIME, TWZ],
      [
        "an imported require",
        'include(Post, Acc);\nimport { require } from "x";\nf(require);',
        TIME,
        TWZ,
      ],
      [
        "a default require",
        'include(Post, Acc);\nimport require from "x";\nf(require);',
        TIME,
        TWZ,
      ],
      ["a re-exported require", 'include(Post, Acc);\nexport { require } from "x";', TIME, TWZ],
      ["an assigned resolve", "include(Post, Acc);\n({ resolve } = require);", TIME, TWZ],
      [
        "a label and a type",
        "include(Post, Acc);\nrequire: for (;;) break require;\nlet t: require.X;",
        TIME,
        TWZ,
      ],
      ["a loop target", "include(Post, Acc);\nfor (require in o) f();", TIME, TWZ],
      ["a taken resolve", "include(Post, Acc);\nconst { resolve } = require;", TIME, TWZ],
      ["a held module.require", "const r = module.require;\nmix(User, r(v).Acc);"],
      ["a require taken from module", "const { require: r } = module;\nmix(User, r(v).Acc);"],
      ["a held created require", "const require = createRequire(u);\nf(require);"],
      ["an option key named require", "include(Post, Acc);\nf({ require: true });", TIME, TWZ],
      ["a property named require", "include(Post, Acc);\nf(o.require);", TIME, TWZ],
      ["a binding", "include(Post, Acc);\nconst require = createRequire(u);", TIME, TWZ],
      ["a flag", "include(Post, Acc);\nfunction g(require) { f(require); }", TIME, TWZ],
      ["require.resolve()", 'include(Post, Acc);\nf(require.resolve("a"));', TIME, TWZ],
      ["typeof require", "include(Post, Acc);\nf(typeof require);", TIME, TWZ],
      ["module.require()", 'mix(User, module.require("../app/models/post/acc.js").Acc);'],
    ])(
      "types a model that includes no concern beside one included through %s",
      (how, write, ...types) => {
        const app = {
          ...concern(`base.x = ["sent_at"];`, BASE, how === "its class" ? INCLUDE : ""),
          "app/models/post/outer.ts": `import { Acc } from "./acc.js";\nexport const Outer = defineModule({ [included](base) { include(base, Acc); } });\n`,
          "app/models/draft.ts": `import { Post } from "./post.js";\nexport class Draft extends Post { static tableName = "posts"; }\n`,
          "config/time.ts": `${both}import { Acc } from "../app/models/post/acc.js";\nimport { Outer } from "../app/models/post/outer.js";\nimport { include as mix } from "@blazetrails/activesupport";\n${write}\n`,
          "config/zone.ts": x(
            `${BASE}\nimport { User } from "../app/models/user.js";\nexport const Acb = defineModule({ [included](base: typeof Base) { base.x = ["b_at"]; } });\n${how === "two models" ? "" : "include(User, Acb);"}\n`,
          ),
        };
        const [own, other] = types.length > 0 ? types : either;
        expect(readers(app, "post", SENT_AT)).toEqual([own, own]);
        expect(readers(app, "draft", SENT_AT)).toEqual([own, own]);
        expect(readers(app, "user", SENT_AT)).toEqual([other, other]);
      },
    );

    test("types the macros of a concern included from another file", () => {
      const app = {
        ...concern(`base.hasMany("users");\nbase.x = ["sent_at"];`),
        ...models(),
        "config/time.ts": `import { Post } from "../app/models/post.js";\nimport { Acc } from "../app/models/post/acc.js";\ninclude(Post, Acc);\n`,
      };
      expect(readers(app, "post", USERS)).toEqual(["users", "users"]);
      expect(readers(app, "post", SENT_AT)).toEqual([TIME, TIME]);
    });

    const own = "const concern = extend(Acc, Concern);\nconcern.included";
    test.each([
      ["a const", `const Acc = {};\n${own}(null, function () { this.USERS; });`],
      ["an expression", "const Acc = defineModule({ [included]: (base) => base.USERS });"],
      ["a cast module", "const Acc = defineModule({ [included](base) { base.USERS; } }) as Y;"],
      ["satisfies", "const Acc = defineModule({ [included](base) { base.USERS; } } satisfies X);"],
      ["a cast", "const Acc = defineModule({ [included](base) { (base as any).USERS; } });"],
      ["a default export", "default defineModule({ [included](base) { base.USERS; } });"],
    ])("types an included hook written with %s", (_, text) => {
      const hook = `export ${text.replace("USERS", 'hasMany("users")')}\n`;
      const app = { ...concern(""), "app/models/post/acc.ts": hook };
      const post = app["app/models/post.ts"];
      app["app/models/post.ts"] = text.startsWith("default")
        ? post.replace("{ Acc }", "Acc")
        : post;
      expect(readers(app, "post", USERS)).toEqual(["users", "users"]);
    });

    test.each([
      ["a package", "o: import('pkg').A<User>", 'o: import("pkg").A<import("./user.js").User>'],
      ["a relative import type", "o: import('../user.js').User", 'o: import("./user.js").User'],
      ["a typeof import type", "o: typeof import('./opt.js')", 'o: typeof import("./post/opt.js")'],
      ["an export clause", "o: Opt", 'o: import("./post/acc.js").Opt'],
      ["a renaming export clause", "o: Named", 'o: import("./post/acc.js").Other'],
      ["a default export clause", "o: Lone", 'o: import("./post/acc.js").default'],
    ])("writes a scope parameter's %s for the model's file", (_, parameter, expected) => {
      const app = concern(
        `base.scope("by", function (${parameter}) { return this; });`,
        `interface Opt {}\ninterface Named {}\ninterface Lone {}\nexport { Opt };\nexport type { Named as Other, Lone as default };`,
      );
      const by = /static by: .*?\(this: __Class, (.*?)\): import/;
      expect(readers(app, "post", by)).toEqual([expected, expected]);
    });

    test("declares a scope function's own type parameters", () => {
      const hook = `base.scope("by", function <T extends User, U extends Hidden>(u: T, v: U) { return this; });`;
      const app = concern(hook, "interface Hidden {}");
      const by = /static by: \{ <__Class extends .*?, (T.*?)\): [i(]/;
      const expected = 'T extends import("./user.js").User, U>(this: __Class, u: T, v: U';
      expect(readers(app, "post", by)).toEqual([expected, expected]);
    });

    const page = 'typeof import("./post/acc.js").Page';
    const unlessAny = (type: string, pattern: string): string =>
      `(${type} extends infer __F ? 0 extends 1 & __F ? any : (__F extends ${pattern} ? __R : unknown) : never)`;
    const returned = (holder: string, name: string): string =>
      unlessAny(
        `(["${name}", NonNullable<${holder}>] extends [infer __K, infer __L] ? 0 extends 1 & __L ? any : __K extends keyof __L ? __L[__K] : __K extends string ? unknown : __L extends Iterable<infer __R> ? __R : unknown : never)`,
        "(...args: any) => infer __R",
      );
    const AR = 'import("@blazetrails/activerecord")';
    const MODEL = 'InstanceType<__R["model"]>';
    const called = (klass: string, name: string): string =>
      `(${returned(klass, name)} extends infer __R ? __R extends ${AR}.Relation<any, infer __G extends boolean, any> ? (0 extends 1 & ${MODEL} ? true : [keyof ${MODEL}] extends [keyof ${AR}.Base] ? [${AR}.Base] extends [${MODEL}] ? true : false : false) extends true ? ${klass} extends { prototype: infer __P extends ${AR}.Base } ? ${AR}.Relation<__P, __G> : __R : __R : __R : never)`;
    const load = called(page, "load");
    const text = called(page, "named");
    const CAST = 'import("./post/acc.js").Page';
    const POST = 'import("@blazetrails/activerecord").Relation<Post>';
    const member = (holder: string, name: string, method = "(...args: any) => infer __R") =>
      `(${holder} extends { "${name}": ${method} } ? __R : unknown)`;
    test.each([
      ["a value", "return new Page();", "PAGE"],
      ["a value on one path", "if (a) return new Page();", "PAGE | undefined"],
      ["a relation", "return this.where(a);", member(POST, "where")],
      ["nothing", "throw a;", "never"],
    ])("types an async scope that returns %s by its promise", (_, body, expected) => {
      const by = /static by: .*?\): \((.*?)\) extends infer __Return/;
      const made = unlessAny(page, "abstract new (...args: any) => infer __R");
      const awaited = expected.replace("PAGE", made);
      for (const annotation of ["", ": Promise<Hidden>"]) {
        const hook = `base.scope("by", async function (a: any)${annotation} { ${body} });`;
        const app = concern(hook, "export class Page {}\ninterface Hidden {}");
        const type = `Promise<Awaited<${awaited}>>`;
        expect(readers(app, "post", by)).toEqual([type, type]);
      }
    });

    const earlier = "{ (...args: any): infer __R; (...args: any): any }";
    const none = 'null | undefined | false | 0 | ""';
    const numeric = (type: string) =>
      `(NonNullable<${type}> extends infer __T ? __T extends number ? number : __T extends bigint ? bigint : number | bigint : never)`;
    const sum = (left: string, right: string) =>
      `([${left}, ${right}] extends [infer __A, infer __B] ? true extends (unknown extends __A ? false : [__A] extends [string] ? true : false) | (unknown extends __B ? false : [__B] extends [string] ? true : false) ? string : unknown extends __A | __B ? string | number | bigint : [__A, __B] extends [number, number] ? number : [__A, __B] extends [bigint, bigint] ? bigint : string | number | bigint : never)`;
    const falsy = `(boolean extends infer __T ? __T extends string ? "" : __T extends number ? 0 : Extract<__T, null | undefined | false> : never)`;
    const castThis = `(${returned(`import("./post/acc.js").C`, "m")} extends infer __T ? [unknown] extends [__T] ? ${member(POST, "m")} : __T : never)`;
    const iterated = `(${member(POST, "where")} extends Iterable<infer __R> ? __R : unknown)`;
    test.each([
      ["a function's result", "return Page.load(this);", load],
      ["a branch", "if (a) return this.where(a);\nreturn Page.load(this);", `null | ${load}`],
      ["a condition", "return a ? Page.load(this) : null;", `${load} | null`],
      ["nothing on one path", "if (a) return Page.load(this);", `${load} | null`],
      ["a cast over a scope", "return this.rel() as unknown as Page;", CAST],
      ["a cast this", "return (this as C).m.call(this);", castThis],
      ["another scope", "return this.paged();", member(POST, "paged")],
      ["a class method", "return this.total();", member("(typeof Post)", "total")],
      ["a record", "return this.first();", member(POST, "first", earlier)],
      ["a local function", "return h();\nfunction h(): Page {}", CAST],
      ["from every case", `switch (a) { case 1: default: return Page.load(this); }`, load],
      ["from a loop", "while (true) { return Page.load(this); }", load],
      ["a left loop", "while (true) { if (a) break; return Page.load(); }", `${load} | null`],
      ["before a function", "return Page.load(this);\nfunction g() {}", load],
      ["itself", "return this.by(a);", undefined],
      ["a guarded one", "return !a && Page.load(this);", `${falsy} | ${load}`],
      ["a default", "return b ?? Page.load(this);", `NonNullable<(${CAST} | undefined)> | ${load}`],
      ["either", "return b || 1;", `Exclude<(${CAST} | undefined), ${none}> | number`],
      ["a chosen const", "const p = a ? 1 : this.all();\nreturn p;", "number | null"],
      ["a comparison", "return a > 1;", "boolean"],
      ["a typeof", "return typeof a;", "string"],
      ["a negative", "return -1;", "number"],
      ["an increment", "return a++;", numeric("unknown")],
      ["a sum", "return Page.load() + Page.load() + Page.load();", sum(sum(load, load), load)],
      ["a sum with a string call", "return a + Page.named();", sum("unknown", text)],
      ["a sum with any", "return a + 1;", sum("unknown", "number")],
      ["a joined string", 'return Page.load() + "";', "string"],
      ["a difference", "return Page.load() - Page.load();", numeric(load)],
      ["an array", "return [Page.load(this), a];", `(${load} | unknown)[]`],
      ["a relation", "return this.where(a);", undefined],
      ["an unresolved name", "return hidden.load();", "any"],
      ["a looped record", "for (const p of this.where(a)) return p;", `${iterated} | null`],
      ["a kept condition", "const q = a.b;\nreturn q && this.where(a);", undefined],
      ["a caught error", "try { a(); } catch (e) { return e; }", "any | null"],
      ["an indexed class", "class L { [k: string]: any }\nreturn new L();", "any"],
      ["a hook's local", "return local.load();", "any"],
    ])("types a scope that returns %s", (_, body, expected) => {
      const app = concern(
        `const local = hidden.f();\nbase.scope("paged", () => Page.load());\nbase.scope("by", function (a: any, b?: Page) { ${body} });`,
        `export class Page { static load(r?: any) { return new Page(); } static named() { return ""; } }\nexport interface C { m(): Page }\nconst hidden: any = {};`,
      );
      const post = "app/models/post.ts";
      app[post] = app[post].replace("static {", "static total() { return 1; }\n  static {");
      const by = /static by: .*?\): \((.*?)\) extends infer __Return/;
      expect(readers(app, "post", by)).toEqual([expected, expected]);
    });

    const STUBS = `export declare class Base { isNewRecord(): boolean; static where<T extends typeof Base>(this: T, a?: any): Relation<InstanceType<T>> }
export declare class Relation<T extends M, G extends boolean = false, M extends Base = T> { _take?: T | null; isGrouped: G; get model(): typeof Base & (new () => M); where(a?: any): Relation<T, G, M>; }
`;
    const OPTIONS = {
      target: ts5.ScriptTarget.ES2022,
      module: ts5.ModuleKind.ESNext,
      moduleResolution: ts5.ModuleResolutionKind.Bundler,
      strict: true,
      types: [],
    };
    const stubbedDir = (): string => {
      const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
      const pkg = path.join(dir, "node_modules/@blazetrails/activerecord");
      fs.mkdirSync(pkg, { recursive: true });
      fs.writeFileSync(path.join(pkg, "index.d.ts"), STUBS);
      return dir;
    };

    test("types a scope that returns another model's relation as that relation", () => {
      const scopes = {
        maybe: "(all?: boolean) => all ? User.where() : null",
        authors: "() => User.where({ admin: true })",
        namespaced: "() => ns.User!.where()",
        aliased: "() => { const K = ns.User; return K.where(); }",
        annotated: "(): Relation<User> => User.where()",
        local: "() => { const q: Relation<User> = User.where(); return q; }",
        cast: "() => User.where() as Relation<User>",
        picked: "() => pick().where()",
        taken: "() => { const { User: V } = ns; return V.where(); }",
        indexed: '() => ns["User"].where()',
        held: "() => holder.user.where()",
        called: "() => admins()",
        calledWith: "() => admins(1)",
        heldAsOwn: "() => post.where()",
        bare: "() => String(1)",
        own: "() => Post.where()",
        ownPicked: "() => pickOwn().where()",
        ownHeld: "() => holder.latest.where()",
        same: "function () { return this.where(); }",
        arrow: "() => this.where()",
        base: "function () { return this as Relation<Base>; }",
      };
      const body = Object.entries(scopes).map(([name, fn]) => `this.scope("${name}", ${fn});\n`);
      const app: Record<string, string> = models(`\n  static {\n${body.join("")}  }\n`);
      app["app/models/post.ts"] +=
        `import { User } from "./user.js";\nimport * as ns from "./user.js";\nimport { Base, Relation } from "@blazetrails/activerecord";\nimport { admins, holder, pick, pickOwn, post } from "./held.js";\n`;
      app["app/models/held.ts"] =
        `import { Relation } from "@blazetrails/activerecord";\nimport { Post } from "./post.js";\nimport { User } from "./user.js";\nexport const post = User;\nexport const holder = { user: User, latest: Post };\nexport function pick() { return User; }\nexport function pickOwn() { return Post; }\nexport function admins(n?: number): Relation<User> { return User.where(); }\n`;
      const dir = stubbedDir();
      const main = path.join(dir, "main.ts");
      const texts = readers(app, "post", /([^]*)/);
      const users = ["{ name: string }", "{}"];
      for (const [text, user] of texts.flatMap((t) => users.map((u) => [t, u]))) {
        const types = Object.keys(scopes).flatMap((name) => [
          RegExp(`static (${name}): (\\{.*\\});`).exec(text!)![2],
          `{ ${RegExp(` (${name}<__Relation .*;)`).exec(text!)![1]} }`,
        ]);
        const models = `import { Base, Relation } from "@blazetrails/activerecord";\ndeclare class User extends Base ${user}\ndeclare const ns: { User: typeof User };\ndeclare const holder: { user: typeof User; latest: typeof Post };\ndeclare function pick(): typeof User;\ndeclare function pickOwn(): typeof Post;\ndeclare function admins(n?: number): Relation<User>;\ndeclare const post: typeof User;\ndeclare class Post extends Base { title: string }\ndeclare class Special extends Post { kind: string }\n`;
        const reads = Object.keys(scopes).flatMap((name, i) => [
          `declare const c${i}: typeof Special & { ${name}: ${types[2 * i]} };\nconst s${i} = c${i}.${name}();\n`,
          `declare const r${i}: Relation<Special> & ${types[2 * i + 1]};\nconst t${i} = r${i}.${name}();\n`,
        ]);
        fs.writeFileSync(main, models + reads.join(""));
        const program = ts5.createProgram([main], OPTIONS);
        const checker = program.getTypeChecker();
        const source = program.getSourceFile(main)!;
        expect(program.getSemanticDiagnostics(source).map((d) => d.messageText)).toEqual([]);
        const read = source.statements.filter(ts5.isVariableStatement).flatMap((statement) => {
          const [{ name, initializer }] = statement.declarationList.declarations;
          return initializer ? checker.typeToString(checker.getTypeAtLocation(name)) : [];
        });
        const [other, special] = ["User", "Special"].map((m) => `Relation<${m}, false, ${m}>`);
        const sorted = read.map((type) => type.split(" | ").sort().join(" | "));
        const both = `${special} | ${other}`;
        const expected = [both, ...Array(13).fill(other), "string", ...Array(6).fill(special)];
        expect(sorted).toEqual(expected.flatMap((type) => [type, type]));
      }
      fs.rmSync(dir, { recursive: true, force: true });
    });

    test.each([0, 1, 2])("types a scope by the value each return form gives, part %i", (part) => {
      const chain = (levels: number, body: (i: number) => string, base = ""): string =>
        Array.from({ length: levels + 1 }, (_, i) => {
          return `class C${i}${i > 0 ? ` extends C${i - 1}` : base} { ${body(i)} }`;
        }).join("\n");
      const fields = (levels: number, base = "") => chain(levels, (i) => `m${i} = 1;`, base);
      const supers = (levels: number, base = "") =>
        chain(
          levels,
          (i) =>
            i === 0
              ? "run() { return 1; } go() { return 1; } end() { return 1; }"
              : "run() { return super.run() + 1; } go() { return super.go() + this.run(); } end() { return super.end() + this.go(); }",
          base,
        );
      const holders = (levels: number) =>
        Array.from({ length: levels + 1 }, (_, i) =>
          i === 0 ? "class C0 {}" : `class C${i} { a = new C${i - 1}(); b = new C${i - 1}(); }`,
        ).join("\n");
      const hub = (count: number, base = "", again = "") => {
        const held = Array.from({ length: count }, (_, i) => i);
        const classes = held.map((i) => `class F${i}${base} { k${i} = 1; }\n`);
        const fields = ["f", again]
          .filter(Boolean)
          .flatMap((f) => held.map((i) => `${f}${i} = new F${i}();`));
        return `${classes.join("")}class Hub { ${fields.join(" ")} }`;
      };
      const line = (levels: number, base = "") =>
        Array.from({ length: levels + 1 }, (_, i) =>
          i === 0 ? `class C0${base} { k = 1; }` : `class C${i}${base} { a = new C${i - 1}(); }`,
        ).join("\n");
      const leveled = (levels: number, head: string, members: (made: string) => string) =>
        Array.from(
          { length: levels },
          (_, i) => `class C${i + 1}${head} { ${members(`new C${i}()`)} }`,
        ).reduce((all, text) => `${all}\n${text}`, "class C0 { v!: T; }");
      const doubled = (levels: number) => leveled(levels, "", (c) => `a = ${c}; b = ${c};`);
      const tripled = (levels: number) =>
        leveled(levels, " extends Sec", (c) =>
          ["a", "b", "c"].map((name) => `${name}() { return ${c}; }`).join(" "),
        );
      const opened = (levels: number) =>
        Array.from({ length: levels + 1 }, (_, i) =>
          i === 0
            ? "class C0 { v!: T; }"
            : `class C${i} extends Sec { a() { return new C${i - 1}(); } }`,
        ).join("\n");
      const generic = (levels: number) =>
        Array.from({ length: levels + 1 }, (_, i) =>
          i === 0
            ? "class C0<T> { v!: T; }"
            : `class C${i}<T> { a = new C${i - 1}<T>(); b = new C${i - 1}<T[]>(); }`,
        ).join("\n");
      const all: [body: string, type: string][] = [
        ["return a + 1;", "string | number | bigint"],
        ["return a + Page.named();", "string"],
        ['return Page.load()["title"];', "string"],
        ["let n;\nreturn (n = Page.load());", "Page"],
        ["return (b ??= Page.load());", "Page"],
        ["let p = 1;\nif (a) p = Page.load();\nreturn p;", "number | Page"],
        ["const { title } = Page.load();\nreturn title;", "string"],
        ["const [p, ...rest] = Page.all();\nreturn rest;", "Page[]"],
        ["const { n = 1 } = Page.opts();\nreturn n;", "number"],
        ["let p;\n[p = 1] = Page.all();\nreturn p;", "number | Page"],
        ["for (const k in a) return k;", "string | null"],
        ["return n;", "number"],
        ["return h(b);\nfunction h(x) { return x instanceof Page; }", "boolean"],
        ["return h(1, Page.load());\nfunction h<T>(...xs: T[]): Set<T> {}", "Set<number | Page>"],
        ["return h({ T: b! });\nfunction h<T>(x: { T: T }): T {}", "Page"],
        ["return h([b!]);\nfunction h<T extends any[]>(x: [...T]): T {}", "Page[]"],
        ["return a as (r: Page) => typeof r;", "(r: Page) => Page"],
        ["return ((r) => r) as (r: Page) => typeof r;", "(r: Page) => Page"],
        ["return a as (wrap: Page) => typeof wrap;", "(wrap: Page) => Page"],
        ["const q = 1;\nreturn a as (r: Page) => typeof q;", "any"],
        ["const z = {} as I;\nz.k = 1;\nreturn z;\ninterface I { k?: number }", "any"],
        ["return [] as I[];\ninterface I {}", "any"],
        ["return ({} as unknown) as Hidden;", "any"],
        ["return { a: 1 } as const;", "{ a: number; }"],
        ["class L { run() { return 1; } }\nreturn new L();", "{ run: (...args: any) => number; }"],
        ["class L { run() { return 1; } }\nreturn new L().run();", "number"],
        ["return new (class { run() { return 1; } })().run();", "number"],
        [
          "class L { a = 1; b?: Page; c: Page[] = []; get d() { return ''; } set e(v: Page) {} }\nreturn new L();",
          "{ a: number; b?: Page | undefined; c: Page[]; d: string; e: Page; }",
        ],
        [
          "class L { a; b: Hidden; c: Hidden = {}; d() { return a; } next(): this { return this; } }\nreturn new L();",
          "{ a: unknown; b: unknown; c: unknown; d: (...args: any) => unknown; next: (...args: any) => any; }",
        ],
        ["class L { constructor(public q: Page, y: Page) {} }\nreturn new L();", "{ q: Page; }"],
        [
          "class L { #a = 1; private b = 2; c() { return this.#a; } }\nreturn new L().c();",
          "number",
        ],
        [
          "class L { #a = 1; private b = 2; protected c = 3; d = 4; }\nreturn new L();",
          "{ d: number; }",
        ],
        ["class L { n = 1; a() { return () => this.n; } }\nreturn new L().a()();", "number"],
        ["class L { b?: Page; a() { return this.b; } }\nreturn new L().a();", "Page | undefined"],
        [
          "class L { a = 1; b(): typeof this.a { return this.a; } }\nreturn new L().b();",
          "unknown",
        ],
        [
          "class L { a = this; b() { return this; } }\nreturn new L().a;",
          "{ a: any; b: (...args: any) => any; }",
        ],
        ["class L { static a; static { this.a = this.b; } }\nreturn L.a;", "unknown"],
        ["class L { *a() {} async b() { return 1; } }\nreturn new L().b();", "Promise<number>"],
        ["class L { *a() {} }\nreturn new L().a();", "Generator<never, undefined, unknown>"],
        [
          "class L { [Symbol.iterator]() { return b!; } }\nreturn new L()[Symbol.iterator];",
          "(...args: any) => Page",
        ],
        ["class L { f(v: Outer) { return v; } }\nreturn new L().f(b);", "unknown"],
        ["return new Outer().o();", "number"],
        [
          "class L extends Page { a = 1; }\nreturn h(new L());\nfunction h<T extends Page>(v: T): Set<T> {}",
          "Set<{ a: number; } & Page>",
        ],
        ["class L extends a.K { a = 1; }\nreturn new L().a;", "any"],
        ["class L { a = 1; }\nconst l = new L();\nreturn [l, l.a];", "(number | { a: number; })[]"],
        ["class L { a = this.b; b = this.a; }\nreturn new L();", "{ a: unknown; b: unknown; }"],
        ["class L { a() { return new L(); } b = 1; }\nreturn new L().b;", "number"],
        [
          "class L { a() { return new L(); } b = 1; }\nreturn new L().a();",
          "{ a: (...args: any) => any; b: number; }",
        ],
        ["class L { a(): string; a(): number; a() {} b = 1; }\nreturn new L().a;", "unknown"],
        ["class L { a(x: 1): Page; a(x: 2): Page; a() {} }\nreturn new L().a();", "Page"],
        ["class L extends Page { run() { return 1; } }\nreturn new L().title;", "string"],
        ["class L extends Page { run() { return this.pages; } }\nreturn new L().run();", "Page[]"],
        [
          "class L extends Page { title = 1; }\nreturn new L();",
          "{ pages: Page[]; } & { title: number; }",
        ],
        ["class L extends Page { title = 1; }\nreturn new L().title;", "number"],
        ["class L extends Page { title = 1; }\nreturn new L().pages;", "Page[]"],
        [
          "class L extends Page { a = 1; }\nclass M extends L { b = ''; }\nreturn new M().a;",
          "number",
        ],
        ["class L { a = 1; static s() { return 1; } }\nreturn L.s();", "number"],
        [
          "class L { a = 1; static s() { return 1; } }\nreturn L;",
          "{ s: (...args: any) => number; } & { prototype: { a: number; }; } & (new (...args: any) => { a: number; })",
        ],
        ["class L { static n = 1; static s() { return this.n; } }\nreturn L.s();", "number"],
        ["class L extends Page { static named() { return 1; } }\nreturn L.named();", "number"],
        ["class L extends Page { static s = 1; }\nreturn L.count();", "number"],
        ["class L { static s = 1; }\nreturn new L();", "{}"],
        ["abstract class L { abstract a(): Page; }\nreturn a as any as L;", "any"],
        [
          "abstract class L { abstract a(): Page; }\nclass M extends L { b = 1; }\nreturn new M().a();",
          "Page",
        ],
        [
          "class L<T, U extends object> { v: T; w: WeakSet<U>; }\nreturn new L();",
          "{ v: any; w: WeakSet<any>; }",
        ],
        ["class L { [a]() {} b = 1; }\nreturn new L().b;", "number"],
        ["class L { a = 1; }\ninterface L { b: 1 }\nreturn new L();", "any"],
        ["class L { own: Local; }\nreturn new L();", "{ own: unknown; }"],
        ["class L { all() { return 1; } }\nreturn new L().all();", "number"],
        ["class L { a = 1; }\nreturn new L() as Hidden;", "any"],
        ["class L { a = 1; }\nreturn new L() as unknown as Hidden;", "any"],
        ["class L { a = 1; }\nconst z = new L() as Hidden;\nreturn z;", "any"],
        ["return (a ? {} : {}) as Hidden;", "any"],
        ["class L extends Page.any() { a = 1; }\nreturn new L();", "any"],
        ["class L extends Page.any() { static a = 1; }\nreturn L;", "any"],
        ["const A = class { q = 1; }, B = class { r = 2; };\nreturn new A();", "{ q: number; }"],
        ["class L {}\ninterface L { b: 1 }\nreturn new L();", "any"],
        ["class L extends Page {}\ninterface L { b: 1 }\nreturn new L();", "any"],
        ["return new Spaced();", "any"],
        [
          "const self = this;\nclass L { rel = self; o?: Page; }\nreturn new L().o;",
          "Page | undefined",
        ],
        ["const self = this;\nclass L { rel = self; o = 1; }\nreturn new L().o;", "number"],
        ["const self = this;\nclass L { rel = self; }\nreturn new L().o;", "unknown"],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass M extends L { page() { return new Bigger(); } }\nreturn new M().page();",
          "Bigger",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass M extends L { a = 1; }\nreturn new M().page();",
          "Big",
        ],
        ["class L extends Ov { over() { return new Big(); } }\nreturn new L().over();", "Big"],
        ["class L extends Ov { over() { return new Big(); } }\nreturn new L().two(1);", "string"],
        [
          "class L extends Page { a = 1; }\nreturn new L().pages.reduce((n, p) => n + 1, 0);",
          "unknown",
        ],
        [
          "class L extends Sec { run() { return 2; } }\nclass M { k = new L(); }\nreturn h(new M().k);\nfunction h<T extends Sec>(v: T): Set<T> {}",
          "Set<{ run: (...args: any) => number; } & Sec & { run: (first?: any, ...args: any) => number; }>",
        ],
        ["class L extends Sec { run() { return super.run(); } }\nreturn new L().run();", "number"],
        [
          "class L extends Page { static named() { return super.count(); } }\nreturn L.named();",
          "number",
        ],
        [
          "class L { static v() { return L.w(); } static w() { return 1; } }\nreturn L.v();",
          "number",
        ],
        ["class L { static w = 1; n() { return L.w; } }\nreturn new L().n();", "number"],
        ["class L { static v() { return L.v(); } }\nreturn L.v();", "never"],
        ["class L { e() { return a as any; } }\nreturn new L().e();", "any"],
        ["class L { a = (a as any).b; }\nreturn new L().a;", "any"],
        ["class L { e = (): any => 1; }\nreturn new L().e();", "any"],
        ["class L { e = (): Hidden => ({}); }\nreturn new L().e();", "unknown"],
        ["class L { o = { e(): any { return 1; } }; }\nreturn new L().o.e();", "any"],
        ["return (): any => 1;", "(...args: any) => any"],
        ["class L extends Map { a = 1; }\nreturn new L().get('');", "any"],
        ["class L extends Array { a = 1; }\nreturn new L()[0];", "any"],
        ["class L extends Set { a = 1; }\nreturn new L();", "{ a: number; } & Set<any>"],
        ["class L extends Box { a() { return this.v; } }\nreturn new L().a();", "any"],
        [`${supers(3)}\nreturn new C3().end();`, "number"],
        [`${supers(8)}\nreturn new C8().end();`, "number"],
        [`${fields(12)}\nreturn new C12().m0;`, "number"],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass H { l = new L(); }\nreturn new H().l.page();",
          "Big",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass H { get l() { return new L(); } }\nreturn new H().l.page();",
          "Big",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass H { m() { return new L(); } }\nreturn new H().m().page();",
          "Big",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass H { static l = new L(); }\nreturn H.l.page();",
          "Big",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass H { constructor(public l = new L()) {} }\nreturn new H().l.page();",
          "Big",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass H { l = [new L()]; }\nreturn new H().l[0].page();",
          "Big",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass H { l = new L(); }\nclass I { k = new H(); }\nreturn new I().k.l.page();",
          "Big",
        ],
        ["class L extends Page.any() { a() { return 1; } }\nreturn new L().a();", "number"],
        ["class L extends Page.any() { static a() { return 1; } }\nreturn L.a();", "number"],
        ["class L extends (a as any) { a() { return 1; } }\nreturn new L().a();", "number"],
        ["class L { e() { return (a as any).foo(); } }\nreturn new L().e();", "any"],
        ["class L { e() { return <any>a; } }\nreturn new L().e();", "any"],
        ["class L { e(z: any) { return z; } }\nreturn new L().e();", "any"],
        [
          "return h(b!);\nfunction h<T>(v: T) { class K extends Sec { k: T; page() { return new Big(); } } return new K().k; }",
          "Page",
        ],
        [
          "return h(b!);\nfunction h<T>(v: T) { class K extends Sec { k: T; page() { return new Big(); } } return new K().page(); }",
          "Big",
        ],
        ["class L<T> { k = new (class { v!: T; })(); }\nreturn new L<Page>().k.v;", "Page"],
        ["class L extends Page.any() { a = 1; }\nreturn new L().zz();", "any"],
        ["class L extends Page.any() { a() { return this.zz(); } }\nreturn new L().a();", "any"],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass M { page() { return 1; } }\nreturn (a ? new L() : new M()).page();",
          "number | Big",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass H { l = [[new L()]]; }\nfor (const q of new H().l[0]) return q.page();",
          "Big | null",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nclass H { l = new L(); }\nreturn h(new H().l);\nfunction h<T extends Sec>(v: T): T {}",
          "{ page: (...args: any) => Big; } & Sec & { page: (first?: any, ...args: any) => Big; }",
        ],
        [
          "class L extends Sec { page() { return new Big(); } }\nconst { l: { page } } = { l: new L() };\nreturn page();",
          "Big",
        ],
        [
          "class L { a() { return [new L()]; } b = 1; }\nclass M { l = new L(); }\nreturn new M().l.b;",
          "number",
        ],
        [`${fields(12, " extends Page")}\nreturn new C12().title;`, "string"],
        [`${supers(6, " extends Page")}\nreturn [new C6()][0].end();`, "number"],
        [`${holders(12)}\nreturn new C12()${".a".repeat(12)};`, "object"],
        [`${holders(6)}\nreturn [new C6()][0]${".a".repeat(6)};`, "object"],
        ["class M<U> extends Box<U> {}\nreturn new M<Page>().v;", "Page"],
        ["class M<U = Page> extends Box<U[]> {}\nreturn new M().v;", "Page[]"],
        [
          "class A<T> { a!: T; }\nclass M<U> extends A<U> {}\nreturn new M<Page>();",
          "{ a: Page; }",
        ],
        [
          "class L extends Sec { a = 1; page() { return new Big(); } }\nreturn h(new L()).a;\nfunction h<T extends Sec>(v: T): T {}",
          "number",
        ],
        [
          "class L extends Sec { a = 1; page() { return new Big(); } }\nreturn h(new L()).page();\nfunction h<T extends Sec>(v: T): T {}",
          "Big",
        ],
        [
          "class L extends Sec { a = 1; page() { return new Big(); } }\nconst { a: q } = h(new L());\nreturn q;\nfunction h<T extends Sec>(v: T): T {}",
          "number",
        ],
        [
          "class L extends Sec { a = 1; page() { return new Big(); } }\nclass H { k = h(new L()); }\nreturn new H().k.a;\nfunction h<T extends Sec>(v: T): T {}",
          "number",
        ],
        [
          "class L extends Sec { a = 1; page() { return new Big(); } }\nreturn h([new L()]).page();\nfunction h<T extends Sec>(v: T[]): T {}",
          "Big",
        ],
        ["class L { a = 1; }\nreturn new L().toString();", "string"],
        ["class L { static a = 1; }\nreturn L.name;", "string"],
        ["class L extends Page { a = 1; }\nreturn new L().toString();", "string"],
        ["class L { '__I0' = 1; a!: '__I0'; }\nreturn new L().a;", '"__I0"'],
        [`${hub(12)}\nreturn [new Hub()][0].f11.k11;`, "number"],
        [`${hub(12, " extends Sec")}\nreturn [new Hub()][0].f11.run();`, "number"],
        [`${hub(12, "", "g")}\nreturn [new Hub()][0].g11.k11;`, "number"],
        [`${line(12)}\nreturn [new C12()][0]${".a".repeat(12)}.k;`, "number"],
        [`${generic(4)}\nreturn [new C4<Page>()][0].a.b.a.b.v;`, "Page[][]"],
        [`${generic(12)}\nreturn new C12<Page>();`, "any"],
        ["class L extends Page.any() { a = 1; }\nreturn new L().constructor.foo;", "any"],
        ["class L extends Page.any() { a = 1; }\nreturn new L().toString().foo;", "any"],
        ["class L extends Page.any() { a = 1; }\nreturn L.name;", "any"],
        ["class L { t() { return this.toString(); } }\nreturn new L().t();", "string"],
        ["class L { t() { return this.constructor.name; } }\nreturn new L().t();", "string"],
        [
          "class L { static t() { return this.name; } static u() { return L.name; } }\nreturn [L.t(), L.u()];",
          "string[]",
        ],
        [`${line(3, " extends Sec")}\nreturn [new C3()][0].a.a.a.k;`, "number"],
        [`${line(20, " extends Sec")}\nreturn new C20();`, "any"],
        [`return h(b!);\nfunction h<T>(v: T) { ${opened(2)}\nreturn new C2().a().a().v; }`, "Page"],
        [`return h(b!);\nfunction h<T>(v: T) { ${opened(8)}\nreturn new C8(); }`, "any"],
        ["class L extends Page.any() { a = 1; }\nreturn L.zz();", "any"],
        ["class L extends Page.any() { a = 1; }\nreturn L.zz().foo;", "any"],
        [
          "class L extends Page.any() { a = 1; }\nclass M extends L { b = 1; }\nreturn M.zz();",
          "any",
        ],
        [
          "class L extends mixin(Page) { a = 1; }\nreturn L.create().foo;\nfunction mixin(k: any): any {}",
          "any",
        ],
        ["class L { a: any = 1; static s: any = 1; }\nreturn new (new L().a)();", "any"],
        ["class L { a: any = 1; static s: any = 1; }\nreturn new L.s.K().x;", "any"],
        ["class L extends Page.any() { a = 1; }\nreturn new L.zz();", "any"],
        [
          "class L { a: any = 1; static s: any = 1; }\nfor (const q of new L().a) return q.x;",
          "any",
        ],
        [
          "class L { a: any = 1; static s: any = 1; }\nconst [, ...q] = new L().a;\nreturn q;",
          "any[]",
        ],
        ["class L { a: any = 1; static s: any = 1; }\nreturn { k: 1, ...new L().a };", "any"],
        ["class L { a: any = 1; static s: any = 1; }\nreturn new L().a`x`;", "any"],
        ["const self = this;\nclass L { rel = self; a: any = 1; }\nreturn new L()!.a();", "any"],
        [
          "const self = this;\nclass L { rel = self; a: any = 1; }\nreturn (b ?? new L()).a();",
          "any",
        ],
        ["class L { a: any = 1; static s: any = 1; }\nreturn new L().a[a].x;", "any"],
        ["class L extends Page.any() { a = 1; }\nreturn L[a];", "any"],
        [
          `const self = this;\nclass L { rel = self; a: any = 1; }\nreturn new L()!.rel${".where(a)".repeat(10)};`,
          "Relation<Post, false, Post>",
        ],
        ["const self = this;\nclass L { rel = self; }\nreturn new L()!.toString();", "string"],
        ["const self = this;\nclass L { rel = self; }\nreturn L!.name;", "string"],
        [
          "const self = this;\nclass L { rel = self; g: (() => Page) | undefined; }\nreturn new L()!.g?.();",
          "Page | undefined",
        ],
        ["class L { a: any = 1; }\nreturn new L().a();", "any"],
        ["class L { a: any = 1; }\nreturn new L().a.b();", "any"],
        ["class L { static a: any = 1; }\nreturn L.a();", "any"],
        ["class L { constructor(public q: any) {} }\nreturn new L(1).q.go();", "any"],
        ["class L { m(): any {} }\nreturn new L().m().go();", "any"],
        ["class L extends Page.any() {}\nreturn L.zz();", "any"],
        ["class L { a: any = 1; }\nreturn new L().a;", "any"],
        ["class L { static a?: any; }\nreturn L.a;", "any"],
        ["class L { constructor(public q: any) {} }\nreturn new L().q;", "any"],
        ["class L { e(): any { return 1; } }\nreturn new L().e();", "any"],
        ["class L { get e(): any { return 1; } }\nreturn new L().e;", "any"],
        ["class L { set e(v: any) {} }\nreturn new L().e;", "any"],
        ["class L { d(): Hidden { return {}; } }\nreturn new L().d();", "unknown"],
        ["class L { get d(): Hidden[] { return []; } }\nreturn new L().d;", "unknown"],
        [
          "class L { get v() { return 1; } private set v(q) {} }\nreturn new L();",
          "{ v: number; }",
        ],
        ["class L extends Box<Page> { a = 1; }\nreturn new L().v;", "Page"],
        [
          "class L extends Box<Page> { a = 1; b() { return this.v; } }\nreturn new L().b();",
          "Page",
        ],
        ["class L extends Box<Page> {}\nreturn new L().v;", "Page"],
        ["class L extends Box<Hidden> { a = 1; }\nreturn new L();", "any"],
        ["class L extends Array<Page> { a = 1; }\nreturn new L()[0];", "Page"],
        [
          "class L extends Map<string, Page> { a = 1; }\nreturn new L().get('');",
          "Page | undefined",
        ],
        ["class K<T> { v!: T; }\nclass L extends K<Page> { a = 1; }\nreturn new L().v;", "Page"],
        [
          "class L extends Sec { run() { return 2; } }\nreturn h(new L());\nfunction h<T extends Sec>(v: T): T {}",
          "{ run: (...args: any) => number; } & Sec & { run: (first?: any, ...args: any) => number; }",
        ],
        ["class L extends Sec { run() { return 2; } }\nreturn new L().run();", "number"],
        ["class L extends Sec { page() { return new Big(); } }\nreturn new L().page();", "Big"],
        ["class L extends Sec { run() { return ''; } }\nreturn new L().run();", "string"],
        ["class L extends Sec { run(): any { return ''; } }\nreturn new L().run();", "any"],
        ["class L<T = Page> { v!: T; }\nreturn new L();", "{ v: Page; }"],
        ["class L<T> { v!: T; }\nreturn new L<Page>().v;", "Page"],
        ["class L<T, U = T[]> { v!: U; }\nreturn new L<Page>().v;", "Page[]"],
        ["class L<T> { v!: T; }\nreturn new L<Hidden>().v;", "any"],
        ["class L<T = Page> { constructor(public v: T) {} }\nreturn new L(1).v;", "any"],
        ["const L = class<T> { v!: T; };\nreturn new L<Page>().v;", "Page"],
        ["return Page.any() + 1;", "string | number | bigint"],
        ["return Page.any() + Page.named();", "string"],
        ["return Page.count() + Page.count();", "number"],
        ["return Page.big() + Page.big();", "bigint"],
        ["return Page.count() - 1;", "number"],
        ["return Page.big() * Page.big();", "bigint"],
        ["return Page.any() - Page.any();", "number | bigint"],
        ["return Page.maybe() && 1;", 'number | "" | null'],
        ["return b && Page.named();", "string | undefined"],
        ["return Page.maybe() || 1;", "string | number"],
        ["return b ?? 1;", "number | Page"],
        [
          'return { a: 1, "b-c": true, ...Page.opts(), Page: b, m() { return 1; } };',
          'Omit<Omit<{ a: number; "b-c": boolean; }, "title" | "n"> & { title: string; n: number; }, "Page" | "m"> & { Page: Page | undefined; m: (...args: any) => number; }',
        ],
        ["return /a/;", "RegExp"],
        ["return 1n;", "bigint"],
        ["return class extends Page {};", "typeof Page"],
        ["return () => Page.load();", "(...args: any) => Page"],
        ["return function () { return this; };", "(...args: any) => unknown"],
        ["return String.raw`a`;", "string"],
        ["return b?.title;", "string | undefined"],
        ["return b?.pages?.at(0);", "Page | undefined"],
        ["return Page.all()[a];", "Page"],
        ["let n = 1;\nn += 2;\nreturn n;", "number"],
        ["let p;\nif (a) p = Page.load();\nreturn p;", "Page | null"],
        ["let p = 1;\nwhile (a) { if (b) return p; p = Page.load(); }\nreturn 1;", "number | Page"],
        ["const { pages: [p] } = Page.load();\nreturn p;", "Page"],
        [
          "const { title, ...rest } = Page.opts();\nreturn rest;",
          'Omit<{ title: string; n: number; }, "title">',
        ],
        ["const [, p, ...rest] = [1, Page.load()];\nreturn p;", "Page"],
        ["let p;\n({ title: p } = Page.load());\nreturn p;", "string"],
        ["for (const p of Page.all()) return p;", "Page | null"],
        ["return p;", "Page"],
        ["return h();\nfunction h() { return a ? 1 : Page.load(); }", "number | Page"],
        ["const h = async () => Page.load();\nreturn h();", "Promise<Page>"],
        ["return h(3);\nfunction h(i) { return i ? h(i - 1) : Page.load(); }", "Page"],
        ["return h(1, b!);\nfunction h<T, U>(x: T, y: U): Map<T, U> {}", "Map<number, Page>"],
        ["return h(Page.load());\nfunction h<T>(x: T) { return [x]; }", "Page[]"],
        ["return h<Page>(a);\nfunction h<T>(x: any): T[] {}", "Page[]"],
        ["return wrap(Page.load());", "Set<Page>"],
        ["return Promise.resolve(Page.load());", "Promise<Page>"],
        ["return h(b!);\nfunction h<T extends object>(x: T): WeakSet<T> {}", "WeakSet<Page>"],
        ["return h(b!, 'title');\nfunction h<T, K extends keyof T>(x: T, k: K): T[K] {}", "string"],
        ["return h();\nfunction h<$T extends object>(): WeakSet<$T> {}", "WeakSet<any>"],
        ["return h(a);\nfunction h<T>(x: { f<T>(y: T): T }) { return x.f(1); }", "unknown"],
        ["return h();\nfunction h<T>(): { T: 'T'; v: T } {}", '{ T: "T"; v: unknown; }'],
        ["return arguments[0];", "any"],
        ["return h(b!);\nfunction h<T extends U, U>(x: T): T {}", "any"],
        ["return h(b!);\nfunction h<T>(x: T): typeof x { return x; }", "Page"],
        ["const q = Page.opts();\nreturn Object.keys(a) as (keyof typeof q)[];", "string[]"],
        ["return h();\nfunction h<T extends Page, U = T[]>(x?: T): U {}", "any[]"],
        ["return h;\nfunction h<T extends I>(): T {}\ninterface I {}", "(...args: any) => unknown"],
        ["return h();\nfunction h(): I { return a; }\ninterface I {}", "any"],
        ["var r = 1;\nvar r = Page.load();\nreturn r;", "any"],
        ["let q = Page.maybe();\nif (q) return q.length;\nreturn 1;", "unknown"],
        ["const { title: q = 1 } = b ?? {};\nreturn q;", "unknown"],
        ["let q = 1;\nif (a) q = Page.load();\nelse return q;", "number | Page | null"],
        ["return { title: 1, ...b }.title;", "string | number"],
        ["return { n: a + '', ...Page.some() }.n;", "string | number | undefined"],
        [
          "const self = this; class L { rel = self; g?: (() => Page) | null; }\nreturn new L()!.g?.();",
          "Page | undefined",
        ],
        [
          "const self = this; class L { rel = self; g?: (() => Page) | null; }\nreturn (a ? new L() : null)?.g?.();",
          "Page | undefined",
        ],
        [
          "const self = this; class L { rel = self; constructor(public g?: (() => Page) | null) {} }\nreturn new L()!.g?.();",
          "Page | undefined",
        ],
        [
          "const self = this; class L { rel = self; g?: (() => Page) | (() => Big); }\nreturn new L()!.g?.();",
          "Page | Big | undefined",
        ],
        ["return new Map<string, Page>();", "Map<string, Page>"],
        ["return new Set<Page>();", "Set<Page>"],
        ["return new Box<Page>();", "Box<Page>"],
        ["return new Map<string, Hidden>();", "Map<string, any>"],
        [
          "class L { m = new Map<string, Page>(); s = new Set<Page>(); b = new Box<Page>(); }\nreturn new L();",
          "{ m: Map<string, Page>; s: Set<Page>; b: Box<Page>; }",
        ],
        [
          "class L { m = new Map<string, Page>(); }\nreturn new L().m.get('a');",
          "Page | undefined",
        ],
        ["class L { 3 = 'x'; }\nreturn new L()[3];", "string"],
        ["return { 3: 'x' }[3];", "string"],
        [
          "class L extends Array<Page> { first() { return this[0]; } }\nreturn new L().first();",
          "Page",
        ],
        [
          "class L extends Array<Page> { 1 = ''; first() { return this[1]; } }\nreturn new L().first();",
          "string",
        ],
        [
          "class L extends Array<Page> { at2(i: number) { return this[i]; } }\nreturn new L().at2(1);",
          "Page",
        ],
        [
          "class L extends Page { title = 1; x(k: 'title') { return this[k]; } }\nreturn new L().x('title');",
          "unknown",
        ],
        [
          "class L extends Page { a = 1; x(k: 'title') { return this[k]; } }\nreturn new L().x('title');",
          "string",
        ],
        [
          "class L extends Array<Page> { a = 1; x(k) { return this[k]; } }\nreturn new L().x(1);",
          "Page",
        ],
        [
          "class L { static a = 1; static b() { const x = L; return x.a; } }\nreturn L.b();",
          "number",
        ],
        ["class L { a: Record<string, any> = {}; }\nreturn new L().a[a];", "any"],
        ["class L { a: Record<string, Page> = {}; }\nreturn new L().a[a];", "Page"],
        ["const q: Record<string, any> = {};\nreturn q[a];", "any"],
        ["const q: Record<string, Page> = {};\nreturn q[a];", "Page"],
        ["class L { z = 1; }\nreturn new L()!.toString();", "string"],
        [
          "class L { z = 1; }\nreturn (a ? new L() : null)?.constructor.name;",
          "string | undefined",
        ],
        ["class L { a: any = 1; }\nreturn new L().a.toString();", "any"],
        ["class L { a: any = 1; }\nreturn new L().a!.constructor.name;", "any"],
        ["class L { a: any = 1; ps: Page[] = []; }\nreturn new L().ps[new L().a];", "Page"],
        ["return Page.all()[Page.any()];", "Page"],
        ["class L extends Sec { t() { return this.toString(); } }\nreturn new L().t();", "string"],
        [
          "class L extends Sec { t() { return this.constructor.name; } }\nreturn new L().t();",
          "string",
        ],
        ["class L extends Sec { static t() { return this.name; } }\nreturn L.t();", "string"],
        ["class L extends Sec { static t() { return L.name; } }\nreturn L.t();", "string"],
        [
          "class L extends Sec { toString() { return super.toString(); } }\nreturn new L().toString();",
          "string",
        ],
        [
          "class L extends Error { t() { return this.toString(); } }\nreturn new L().t();",
          "string",
        ],
        [
          "class L extends Box<Page> { t() { return this.toString(); } static u() { return this.name; } }\nreturn [new L().t(), L.u()];",
          "string[]",
        ],
        [
          "class L extends Page.any() { t() { return this.toString(); } }\nreturn new L().t();",
          "any",
        ],
        ["class L extends Page.any() { static t() { return this.name; } }\nreturn L.t();", "any"],
        ["class L { a; constructor() { this.a = 1; } }\nreturn new L().a;", "number"],
        [
          "class L { a; constructor() { if (b) this.a = 1; else this.a = ''; } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { if (b) this.a = 1; } }\nreturn new L().a;",
          "number | undefined",
        ],
        [
          "class L { a; constructor() { this.a = null; if (b) this.a = 1; } }\nreturn new L().a;",
          "number | null",
        ],
        ["class L { a; constructor() { this.a = ''; this.a = 1; } }\nreturn new L().a;", "number"],
        ["class L { a; constructor(q: Page) { this.a = q; } }\nreturn new L(b!).a;", "Page"],
        ["class L { a; constructor() { this.a += 1; } }\nreturn new L().a;", "unknown"],
        [
          "class L { a; constructor() { if (b) return; this.a = 1; } }\nreturn new L().a;",
          "number | undefined",
        ],
        [
          "class L { a; constructor() { this.a = ''; if (b) return; this.a = 1; } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { for (const x of []) { if (x) return; } this.a = 1; } }\nreturn new L().a;",
          "number | undefined",
        ],
        [
          "class L { a; constructor() { if (b) throw 1; else this.a = 1; } }\nreturn new L().a;",
          "number",
        ],
        [
          "class L { a; c; constructor() { this.a = this.c = 1; } }\nreturn [new L().a, new L().c];",
          "number[]",
        ],
        [
          "class L { a; constructor() { b && (this.a = 1); } }\nreturn new L().a;",
          "number | undefined",
        ],
        [
          "class L { a; constructor() { const q = b ? (this.a = 1) : (this.a = ''); } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { this.a = ''; try { this.a = 1; } catch {} } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { this.a = ''; while (b) { this.a = 1; } } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { this.a = ''; for (const x of [1]) { this.a = x; } } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { this.a = ''; switch (a) { case 1: this.a = 1; } } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { this.a = null; try { this.a = Page.load(); } catch {} } }\nreturn new L().a;",
          "Page | null",
        ],
        [
          "class L { a; constructor() { try { this.a = 1; } catch {} } }\nreturn new L().a;",
          "number | undefined",
        ],
        [
          "class L { a; constructor() { this.a = ''; x: { if (b) break x; this.a = 1; } } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { this.a = ''; b?.run(this.a = 1); } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { this.a = ''; (() => { this.a = 1; })(); } }\nreturn new L().a;",
          "unknown",
        ],
        [
          "class L { static a; static { this.a = ''; try { this.a = 1; } catch {} } }\nreturn L.a;",
          "string | number",
        ],
        ["class L { a; constructor() { for (this.a of [1]) {} } }\nreturn new L().a;", "unknown"],
        ["class L { a; constructor() { for (this.a in {}) {} } }\nreturn new L().a;", "unknown"],
        [
          "class L { a; constructor() { try { this.a = 1; } catch { this.a = ''; } } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { try { this.a = 1; } catch { throw 1; } } }\nreturn new L().a;",
          "number",
        ],
        [
          "class L { a; constructor() { try { this.a = 1; } finally { n; } } }\nreturn new L().a;",
          "number",
        ],
        [
          "class L { a; constructor() { try { if (b) return; } finally { this.a = 1; } } }\nreturn new L().a;",
          "number",
        ],
        [
          "class L { a; constructor() { this.a = ''; try { this.a = 1; n; } finally { return; } } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { do { this.a = 1; } while (b); } }\nreturn new L().a;",
          "number",
        ],
        [
          "class L { a; constructor() { for (;;) { if (b) break; this.a = 1; } } }\nreturn new L().a;",
          "number | undefined",
        ],
        [
          "class L { a; constructor() { switch (n) { case 1: this.a = 1; break; default: this.a = ''; } } }\nreturn new L().a;",
          "string | number",
        ],
        [
          "class L { a; constructor() { switch (n) { case 1: this.a = 1; default: this.a = ''; } } }\nreturn new L().a;",
          "string",
        ],
        [
          "class L { a; constructor() { x: for (;;) { for (;;) { if (b) break x; this.a = 1; continue x; } } } }\nreturn new L().a;",
          "number | undefined",
        ],
        [
          "class L { a; constructor() { this.a = ''; b!.pages?.at(0)!.pages.push(this.a = 1); } }\nreturn new L().a;",
          "string | number",
        ],
        ["class L { static a; static { for (this.a of [1]) {} } }\nreturn L.a;", "unknown"],
        [
          "class L { a; constructor() { switch (n) { case 1: this.a = 1; break; case 2: this.a = ''; } } }\nreturn new L().a;",
          "unknown",
        ],
        [
          "class L { a; constructor() { switch (n) { case 1: this.a = 1; break; case 2: n; } } }\nreturn new L().a;",
          "number | undefined",
        ],
        [
          "class L { a; constructor() { switch (n) { case 1: this.a = 1; } this.a = ''; } }\nreturn new L().a;",
          "string",
        ],
        [
          "class L { a; constructor() { this.a = 1; try { this.a = ''; } catch ({ message = (this.a = null) }) {} } }\nreturn new L().a;",
          "string | number | null",
        ],
        [
          "class L { async *a() { yield 1; } async *c() { yield* this.a(); } }\nreturn new L().c();",
          "AsyncGenerator<number, undefined, unknown>",
        ],
        [
          "class L { async *a() { yield Promise.resolve(1); yield* Page.all(); } }\nreturn new L().a();",
          "AsyncGenerator<number | Page, undefined, unknown>",
        ],
        ["class L { static a; static { this.a = 1; } }\nreturn L.a;", "number"],
        ["class L extends Pro { run() { return this.q; } }\nreturn new L().run();", "any"],
        [
          "class K { protected q = 1; }\nclass L extends K { run() { return this.q; } }\nreturn new L().run();",
          "number",
        ],
        [
          "class K<T> { protected q!: T; }\nclass L extends K<Page> { run() { return this.q; } }\nreturn new L().run();",
          "Page",
        ],
        [
          "class K { protected q = 1; }\nclass L extends K { a = 1; }\nreturn new L();",
          "{ a: number; }",
        ],
        [
          "class K { protected q = 1; }\nclass L extends K { a = 1; }\nreturn new L().q;",
          "unknown",
        ],
        ["class L { e<T>(x: T): T { return x; } }\nreturn new L().e(1);", "number"],
        [
          "class L { e<T>(x: T): T { return x; } f() { return this.e(b!); } }\nreturn new L().f();",
          "Page",
        ],
        [
          "class L<U> { e<T>(x: T): Map<T, U> {} }\nreturn new L<Page>().e(1);",
          "Map<number, Page>",
        ],
        ["class L { static e<T>(x: T) { return [x]; } }\nreturn L.e(1);", "number[]"],
        ["class L { a = 1; next() { return this; } }\nreturn new L().next().a;", "number"],
        [
          "class L { a = 1; next(): this { return this; } }\nreturn new L().next().next().a;",
          "number",
        ],
        [
          "class L { a = 1; next() { return this; } }\nreturn new L().next();",
          "{ a: number; next: (...args: any) => any; }",
        ],
        ["class L { a = 1; static make() { return new L(); } }\nreturn L.make().a;", "number"],
        ["class L { a = 1; static make() { return new this(); } }\nreturn L.make().a;", "number"],
        [
          "class L { a = 1; clone() { return new L(); } }\nreturn new L().clone().clone().a;",
          "number",
        ],
        [
          "class L { a = 1; clone() { return new L(); } next() { return this; } }\nclass M extends L { a = ''; b = 2; }\nreturn [new M().clone().a, new M().next().b, new M().next().a];",
          "(string | number)[]",
        ],
        [
          "class L { a = 1; clone() { return new L(); } }\nclass M extends L { a = ''; }\nreturn new M().clone().a;",
          "number",
        ],
        [
          "class L { a = 1; next() { return this; } }\nclass M extends L { b = ''; go() { return this.next().b; } }\nreturn new M().go();",
          "string",
        ],
        [
          "class L extends Sec { a = 1; next() { return this; } }\nreturn new L().next().next().run();",
          "number",
        ],
        ["class L<T> { a!: T; next() { return this; } }\nreturn new L<Page>().next().a;", "Page"],
        [
          "class L<T> { a!: T; clone() { return new L<T>(); } }\nreturn new L<Page>().clone().a;",
          "any",
        ],
        ["class L { b = 1; o() { return { l: this }; } }\nreturn new L().o().l.b;", "number"],
        [
          "class L { *[Symbol.iterator]() { yield 1; } }\nfor (const x of new L()) return x;\nreturn '';",
          "string | number",
        ],
        [
          "class L { *a() { yield* Page.all(); return 1; } }\nreturn new L().a();",
          "Generator<Page, number, unknown>",
        ],
        [
          "class L extends Sec { a = 1; }\nreturn h(new L()).toString();\nfunction h<T extends Sec>(v: T): T {}",
          "string",
        ],
        ["class L { [a]() {} q = 1; }\nreturn new L().zz;", "unknown"],
        [`${line(8, " extends Sec")}\nreturn [new C8()][0]${".a".repeat(8)}.k;`, "number"],
        [
          `${holders(6).replaceAll(" {", " extends Sec {")}\nreturn [new C6()][0]${".a".repeat(6)}.run();`,
          "number",
        ],
        ["class L { g?: () => Page; }\nreturn new L().g!();", "Page"],
        ["class L { g?: () => Page; }\nreturn new L()!.g?.();", "Page | undefined"],
        [
          "class L { a; constructor(k: 'x' | 'y') { switch (k) { case 'x': this.a = 1; return; case 'y': this.a = ''; return; } } }\nreturn new L('x').a;",
          "unknown",
        ],
        [
          "class L { a; constructor() { switch (n) { case 1: n; } this.a = 1; } }\nreturn new L().a;",
          "number",
        ],
        [
          "class L { a; constructor() { switch (n) { case 1: return; case 2: this.a = 1; return; } } }\nreturn new L().a;",
          "number | undefined",
        ],
        ["return Page.any().zz();", "any"],
        ["return new (Page.any().K)();", "any"],
        ["for (const q of Page.any()) return q;", "any"],
        ["return Page.any()[a];", "any"],
        ["return { k: 1, ...Page.any() };", "any"],
        [`return h(b!);\nfunction h<T>(v: T) { ${doubled(16)}\nreturn new C16(); }`, "any"],
        [`return h(b!);\nfunction h<T>(v: T) { ${tripled(3)}\nreturn new C3(); }`, "any"],
      ];
      const forms = all.filter((_, i) => i % 3 === part);
      const scopes = forms.map(
        ([body], i) =>
          `base.scope("s${i}", function (a: any, b?: Page, n = 1, p = new Page()) { ${body} });`,
      );
      const acc = `export class Page {
  title = "";
  pages: Page[] = [];
  static load() { return new Page(); }
  static all(): Page[] { return []; }
  static named(): string { return ""; }
  static any(): any {}
  static count(): number { return 1; }
  static big(): bigint { return 1n; }
  static maybe(): string | 0 | null { return null; }
  static some(): { n?: number } { return {}; }
  static opts() { return { title: "", n: 1 }; }
}
export class Big extends Page { big = 1; }
export class Bigger extends Big { bigger = 1; }
export class Ov { over(x: 1): Page; over(x: 2): Page; over(x: any): any {} two(x: string): Page; two(x: number): string; two(x: any): any {} }
export class Box<T> { v!: T; }
export class Pro { protected q = 1; }
export class Sec { private s = 1; run(): number { return this.s; } page(): Page { return new Page(); } }\n`;
      const app: Record<string, string> = concern(
        `interface Local {}\nclass Outer { o() { return 1; } }\n${scopes.join("\n")}`,
        `interface Hidden {}\nclass Spaced { a = 1; }\nnamespace Spaced { export const z = 1; }\n${acc}import { wrap } from "./wrap.js";`,
      );
      app["app/models/post/wrap.ts"] =
        "export function wrap<T>(x: T): Set<T> { return new Set([x]); }\n";
      const emitted = readers(app, "post", /([^]*)/).map((text) =>
        forms.map(
          (_, i) =>
            RegExp(`static s${i}: .*?\\): \\((.*?)\\) extends infer __Return`).exec(text!)?.[1],
        ),
      );
      const dir = stubbedDir();
      const main = path.join(dir, "main.ts");
      fs.mkdirSync(path.join(dir, "post"));
      fs.writeFileSync(path.join(dir, "post/acc.ts"), acc);
      const globals = path.join(dir, "globals.d.ts");
      fs.writeFileSync(
        globals,
        'declare const __Base: typeof import("@blazetrails/activerecord").Base;\ndeclare class Post extends __Base {}\n',
      );
      for (const texts of emitted) {
        fs.writeFileSync(main, texts.map((type, i) => `declare const s${i}: ${type};\n`).join(""));
        const program = ts5.createProgram([main, globals], OPTIONS);
        const checker = program.getTypeChecker();
        const source = program.getSourceFile(main)!;
        expect(program.getSemanticDiagnostics(source).map((d) => d.messageText)).toEqual([]);
        const read = source.statements.map((statement) => {
          const [{ name }] = (statement as ts5.VariableStatement).declarationList.declarations;
          const type = checker.getTypeAtLocation(name);
          return checker.typeToString(type, undefined, ts5.TypeFormatFlags.NoTruncation);
        });
        expect(Object.fromEntries(forms.map(([body], i) => [body, read[i]]))).toEqual(
          Object.fromEntries(forms),
        );
      }
      fs.rmSync(dir, { recursive: true, force: true });
    });

    test("a change to an inherited list reaches the parent and an assignment does not", () => {
      const app = (write: string) => ({
        "app/models/application-record.ts": record(),
        "app/models/post.ts": model("Post", `\n  static { ${write} }\n`),
        "app/models/user.ts": model("User"),
      });
      const user = (write: string) => readers(app(write), "user", SENT_AT);
      expect(user(`super.${list}.push("sent_at");`)).toEqual(either);
      expect(user(`this.${list}.push("sent_at");`)).toEqual(either);
      expect(user(`this.${list} = super.${list}; this.${list}.push("sent_at");`)).toEqual(either);
      expect(user(`super.${list} = ["sent_at"];`)).toEqual([TWZ, TWZ]);
      expect(user(`this.${list} = []; this.${list}.push("sent_at");`)).toEqual([TWZ, TWZ]);
    });

    test("a list that is only read changes no column", () => {
      const app = {
        "app/models/application-record.ts": record(),
        "app/models/post.ts": model("Post"),
        "config/time.ts": `import { Post } from "../app/models/post.js";\ndescribe("p", () => {\n  const a = [];\n  a.push("z");\n  expect(Post.${list}).toEqual(a);\n  expect(a).toEqual(Post.${list});\n  us.map((u) => u.push(1));\n  const l = Post.${list};\n  for (const n of l) a.push(n, l.join());\n});\n`,
      };
      expect(readers(app, "post", SENT_AT)).toEqual([TWZ, TWZ]);
    });

    test.each([
      ["two blocks' names", `{ const l = Post.x; log(l); }\n{ const l = []; l.push(1); }`, ""],
      [
        "a cycle",
        `const a = [];\nfunction f(l) { f(l); l.push(Post); }\nf(a);\na[0].x = [];`,
        "Post",
      ],
      ["a curried function", `const f = (v) => (k) => { k.x = v; };\nf([])(Post);`, "Post"],
      ["a chosen function", `const f = on ? (k) => { k.x = []; } : log;\nf(Post);`, "Post"],
      ["a wrapped function", `const f = once((k) => { k.x = []; });\nf(Post);`, "Post"],
      ["a function in options", `run({ of: Post, each: (k) => { k.x = []; } });`, "Post"],
      ["a class property", `class H { constructor(public k) {} }\nnew H(Post).k.x = [];`, "Post"],
      ["a held list", `class H { constructor(public l) {} }\nnew H(Post.x).l.pop();`, "Post, User"],
      ["a typed one", `class H { constructor(public k: typeof Post) {} }\nh.k.x = [];`, "Post"],
      ["a class value", `const H = class { constructor(k) { k.x = 1; } };\nnew H(Post);`, "Post"],
      [
        "an inherited constructor",
        `class A { constructor(k) { k.x = 1; } }\nclass B extends A {}\nnew B(Post);`,
        "Post",
      ],
      ["a generator", `function* g() { yield Post; }\nfor (const k of g()) k.x = [];`, "Post"],
      ["a yield", `function* g() { yield Post.x; }\nfor (const l of g()) l.pop();`, "Post, User"],
      ["a taken field", `class H { k: any = Post; f() { const { k } = this; k.x = []; } }`, "Post"],
      ["a taken key", `const o: any = {};\no.k = Post;\nconst { k } = o;\nk.x = [];`, "Post"],
      ["a reassigned key", `const o = { k: Post };\nlet m;\n({ k: m } = o);\nm.x = [];`, "Post"],
      ["a chosen key", `const o: any = {};\no.k = Post;\nconst { [n]: m } = o;\nm.x = [];`, "Post"],
      ["an own key", `const o = { k: Post }, { k } = o;\nk.x = [];\nclass B { k = User; }`, "Post"],
      ["a computed key", `class H { f() { this[n] = Post; this.k.x = []; } }`, "Post"],
      ["a listed key", `o.k = Post;\nfor (const k of Object.values(o)) k.x = [];`, "Post"],
      ["a throw", `function t() { throw Post; }\ntry { t(); } catch (k) { k.x = []; }`, "Post"],
      ["a private field", `class H { #k = Post; f() { this.#k.x = []; } }`, "Post"],
      ["a setter", `class H { set k(v) { v.x = []; } }\nnew H().k = Post;`, "Post"],
      ["a namespace", `namespace N { export const k = Post; }\nN.k.x = [];`, "Post"],
      ["a tagged template", `function t(s, k) { k.x = []; }\nt\`\${Post}\`;`, "Post"],
      ["an assigned default", `let k: any;\n({ k = Post } = {});\nk.x = [];`, "Post"],
      ["an instance's class", `function f(k: C<InstanceType<typeof Post>>) { k.x = []; }`, "Post"],
      ["an instance's constructor", `function f(r: Post) { r.constructor.x = []; }`, "Post"],
      [
        "a method two classes name",
        `class A { f(k) { k.x = []; } }\nclass B { f(k) { log(k); } }\nnew A().f(Post);\nnew B().f(User);`,
        "Post",
      ],
      ["a shared key", `const a = { m: Post }, b = { m: User };\na.m.x = [];\nlog(b.m);`, "Post"],
      ["a shared field", `class A { k = Post; }\nclass B { k = User; }\nnew A().k.x = [];`, "Post"],
      ["a copied object's key", `const a = { m: Post };\nconst b = { ...a };\nb.m.x = [];`, "Post"],
      ["a parameter no write reaches", `function f(k, o) { k.x = []; }\nf(Post, User);`, "Post"],
      ["a second loop", `for (const m of [Post]) m.x = [];\n[User].map(log);`, "Post"],
      ["a string", `const s = JSON.stringify(Post.x);\nseen.push(s);`, ""],
      ["a comparison", `const t = Post.x === other;\nseen.push(t);`, ""],
      ["a copy", `const s = Array.from(Post.x);\ns.push("a");`, ""],
      ["a copied set", `const s = [...new Set(Post.x)];\ns.push("a");`, ""],
      ["a promise", `function f(k: typeof User): Promise<Post> { (k as any).x = []; }`, "User"],
      ["records", `function f(k: typeof User, ps: Array<Post>) { k.x = []; }`, "User"],
      ["records written through", `function f(ps: Array<Post>) { log(ps); User.x = []; }`, "User"],
      ["a call beside the receiver", `const m: any = Post;\nlog(m, User);\nm.x = [];`, "Post"],
      ["a condition", `(is(User) ? Post : Post).x = [];`, "Post"],
      ["an alias's calls", `const f = (k) => { k.x = []; };\nconst g = f;\ng(Post);`, "Post"],
      ["a filled list", `const a = [];\nfill(a, Post);\na[0].x = [];\nlog(User);`, "Post"],
      ["a fill", `const g = (l) => l.push(Post), a = [];\ng(a);\na[0].x = [];`, "Post"],
      ["a rest parameter", `function f(...ks) { for (const k of ks) k.x = []; }\nf(Post);`, "Post"],
      ["a callback", `const f = (g) => g(Post);\nf((k) => { k.x = []; });\nlog(User);`, "Post"],
      ["a taken method", `const { f } = { f(k) { k.x = []; } };\nf(Post);\nlog(User);`, "Post"],
      [
        "a taken callback beside a list",
        `import { run } from "./run.js";\nconst { f } = { f: (k) => { k.push("a"); } };\nrun(Post.x, f);`,
        "Post, User",
      ],
      [
        "a taken function beside a list",
        `import { run } from "./run.js";\nfunction g() {\n  const { h: f } = { h: function (k) { k.push("a"); } };\n  run(Post.x, f);\n}`,
        "Post, User",
      ],
      [
        "a taken callback that reads",
        `import { run } from "./run.js";\nconst { f } = { f: (k) => { k.join(); } };\nrun(Post.x, f);`,
        "",
      ],
      [
        "a passed object's key",
        `const o: any = { k: Post };\nlog(o);\no.k.x = [];\nclass B { k: any = User; g() { log(this.k); } }`,
        "Post",
      ],
      [
        "a passed instance's field",
        `class A { k: any = Post; }\nfunction f(h: any) { h.k.x = []; }\nf(new A());\nclass B { k: any = User; g() { log(this.k); } }`,
        "Post",
      ],
      [
        "a passed unknown's field",
        `class A { k: any = Post; }\nfunction f(h: any) { h.k.x = []; }\nf(new A());\nf(load());\nclass B { k: any = User; g() { log(this.k); } }`,
        "Post, User",
      ],
      ["a returned argument", `const id = (k) => k;\nid(Post).x = [];\nlog(User);`, "Post"],
    ])("types only the columns %s can write as either time", (_, write, written) => {
      const app = {
        "app/models/application-record.ts": record(),
        "app/models/post.ts": model("Post"),
        "app/models/user.ts": model("User"),
        "config/initializers/time.ts": `import { Post } from "../../app/models/post.js";\nimport { User } from "../../app/models/user.js";\n${write.replace(/\bx\b/g, list)}\n`,
      };
      for (const name of ["Post", "User"]) {
        const type = written.includes(name) ? `${TWZ} | ${TIME}` : TWZ;
        expect(readers(app, name.toLowerCase(), SENT_AT)).toEqual([type, type]);
      }
    });

    test("types a column as either time after a write to Base in another file", () => {
      const app = {
        "app/models/application-record.ts": record(),
        "app/models/post.ts": model("Post"),
        "app/models/user.ts": model("User", `\n  static ${list} = ["sent_at"];\n`),
        "app/models/admin.ts": model(
          "Admin",
          `\n  static tableName = "users";\n  static ${list} = [...ActiveRecord.Base.${list}];\n`,
        ),
        "config/initializers/time.ts": `import { Base } from "@blazetrails/activerecord";\nBase.${list} = ["sent_at"];\n`,
      };
      expect(readers(app, "admin", SENT_AT)).toEqual(Array(2).fill(`${TWZ} | ${TIME}`));
      expect(readers(app, "post", SENT_AT)).toEqual(Array(2).fill(`${TWZ} | ${TIME}`));
      expect(readers(app, "user", SENT_AT)).toEqual(Array(2).fill(TIME));
    });

    test.each([
      ['["sent_at"]', TIME],
      ['["other_at"]', TWZ],
      ["[]", TWZ],
      ['["sent_at", ...string[]]', `${TWZ} | ${TIME}`],
    ])("reads the list a package's declaration publishes as %s", (type, expected) => {
      const app = {
        "node_modules/engine/package.json": JSON.stringify({ types: "index.d.ts" }),
        "node_modules/engine/index.d.ts": `import { Base } from "@blazetrails/activerecord";\nexport declare class EngineRecord extends Base {\n  static ${list}: ${type};\n}\n`,
        "app/models/post.ts":
          'import { EngineRecord } from "engine";\nexport class Post extends EngineRecord {}\n',
      };
      expect(readers(app, "post", SENT_AT)[0]).toBe(expected);
    });

    test("does not import a lone model from an unrelated namespace", () => {
      const app = {
        "app/models/application-record.ts": record(),
        "app/models/user.ts": model("User", '\n  static { this.hasMany("posts"); }\n'),
        "app/models/blog/post.ts": model("Post").replace("./", "../"),
      };
      const lone = /import type .* from "(.*post.*)"/;
      expect(readers(app, "user", lone)).toEqual([undefined, undefined]);
      const { "app/models/blog/post.ts": _, ...rest } = app;
      const top = { ...rest, "app/models/post.ts": model("Post") };
      expect(readers(top, "user", lone)).toEqual(["./post.js", "./post.js"]);
    });
  });

  test("keeps a model Base that another framework package augments", () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    };
    write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { module: "nodenext", noEmit: true }, include: ["*.ts"] }),
    );
    write(
      "node_modules/@blazetrails/activerecord/package.json",
      JSON.stringify({ name: "@blazetrails/activerecord", types: "dist/index.d.ts" }),
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/base.d.ts",
      "export declare class Base {}\n",
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/index.d.ts",
      'export { Base } from "./base.js";\n',
    );
    write(
      "node_modules/@blazetrails/actiontext/package.json",
      JSON.stringify({ name: "@blazetrails/actiontext", types: "index.d.ts" }),
    );
    write(
      "node_modules/@blazetrails/actiontext/index.d.ts",
      `declare module "@blazetrails/activerecord" {\n  interface Base {\n    richTextNames(): string[];\n  }\n}\nexport {};\n`,
    );
    write(
      "model.ts",
      `import "@blazetrails/actiontext";\nimport { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\n`,
    );
    const { superKeys } = collectBaseDescendants(path.join(dir, "tsconfig.json"));
    expect(superKeys.has(classKey(path.join(dir, "model.ts"), "Post"))).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  test("virtualizes only the model beside a controller, a job and a mailer, through a symlinked root", () => {
    const real = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const dir = `${real}-link`;
    fs.symlinkSync(real, dir);
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(real, file)), { recursive: true });
      fs.writeFileSync(path.join(real, file), text);
    };
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { module: "nodenext", noEmit: true, types: [] },
        include: ["app/**/*.ts"],
      }),
    );
    const stub = (name: string, types: string) => {
      write(
        `node_modules/@blazetrails/${name}/package.json`,
        JSON.stringify({ name: `@blazetrails/${name}`, types: "dist/index.d.ts" }),
      );
      write(`node_modules/@blazetrails/${name}/dist/index.d.ts`, types);
    };
    stub("activerecord", 'export { Base } from "./base.js";\n');
    write(
      "node_modules/@blazetrails/activerecord/dist/base.d.ts",
      "export declare class Base {}\n",
    );
    stub("actionpack", "export declare namespace ActionController {\n  class Base {}\n}\n");
    stub("activejob", "export declare namespace ActiveJob {\n  class Base {}\n}\n");
    stub("actionmailer", "export declare class Base {}\n");
    write(
      "app/controllers/application-controller.ts",
      'import { ActionController } from "@blazetrails/actionpack";\nexport class ApplicationController extends ActionController.Base {}\n',
    );
    write(
      "app/jobs/application-job.ts",
      'import { ActiveJob } from "@blazetrails/activejob";\nexport class ApplicationJob extends ActiveJob.Base {}\n',
    );
    write(
      "app/mailers/application-mailer.ts",
      'import { Base } from "@blazetrails/actionmailer";\nexport class ApplicationMailer extends Base {}\n',
    );
    write(
      "app/models/post.ts",
      'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\nexport const title: number = new Post().title;\n',
    );
    const configPath = path.join(dir, "tsconfig.json");
    const model = path.join(dir, "app/models/post.ts");
    const others = [
      "controllers/application-controller",
      "jobs/application-job",
      "mailers/application-mailer",
    ].map((file) => path.join(dir, `app/${file}.ts`));
    const schemaColumnsByTable = { posts: { title: "string" } };

    expect([...collectBaseDescendants(configPath).modelFiles]).toEqual([model]);

    const { host } = createArTrailsProgram(configPath, { schemaColumnsByTable });
    expect(host.getOriginalText(model)).toContain("class Post");
    for (const file of others) expect(host.getOriginalText(file)).toBeUndefined();

    const messages: string[] = [];
    createArSolutionBuilder([configPath], {
      schemaColumnsByTable,
      onDiagnostic: (d) => messages.push(d.text),
    }).build();
    expect(messages.join("\n")).toContain("is not assignable to type 'number'");
    expect(messages.join("\n")).not.toContain("Property 'title' does not exist");

    fs.unlinkSync(dir);
    fs.rmSync(real, { recursive: true, force: true });
  });
});
