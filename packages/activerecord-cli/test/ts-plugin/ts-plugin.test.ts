import * as path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import ts from "typescript-5";
import { appModelsPlugin, init } from "../../lib/ts-plugin.js";
import { createArModelsPlugin } from "../../lib/tsc-wrapper/ar-models-plugin.js";
import { parseSchemaTs } from "../../lib/tsc-wrapper/schema-ts-parser.js";

const app = new URL("../../../../examples/twitter-clone/", import.meta.url).pathname.replace(
  /\/$/u,
  "",
);
const probe = `${app}/app/probe.ts`;
const probeText = 'import { Tweet } from "./models/tweet.ts";\ndeclare const t: Tweet;\nt.body;\n';

function languageService(): ts.LanguageService {
  const roots = [
    ...ts.sys.readDirectory(`${app}/app/models`, [".ts"]),
    `${app}/db/schema.ts`,
    probe,
  ];
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => roots,
    getScriptVersion: () => "1",
    getScriptSnapshot: (f) => {
      const text = f === probe ? probeText : ts.sys.readFile(f);
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    getCurrentDirectory: () => app,
    getCompilationSettings: () => ({
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      target: ts.ScriptTarget.ESNext,
      allowImportingTsExtensions: true,
      noEmit: true,
      strict: true,
    }),
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: (f) => f === probe || ts.sys.fileExists(f),
    readFile: (f) => (f === probe ? probeText : ts.sys.readFile(f)),
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
  };
  const service = ts.createLanguageService(host);
  return init({ typescript: ts }).create({
    languageService: service,
    languageServiceHost: host,
    project: { getCurrentDirectory: () => app },
    config: {},
  });
}

describe("activerecord-cli ts-plugin", () => {
  it("shows a schema attribute's type on a generated app's model in a TypeScript 5 tsserver", () => {
    const service = languageService();
    const info = service.getQuickInfoAtPosition(probe, probeText.lastIndexOf("body"));
    const text = ts.displayPartsToString(info?.displayParts);
    expect(text).toContain("Tweet.body");
    expect(text).toMatch(/: string \| null/u);
  });
});

describe("activerecord-cli ts-plugin inputs", () => {
  it("re-reads a model after db/schema.ts changes", () => {
    const model = "/app/app/models/post.ts";
    const schemaFile = "/app/db/schema.ts";
    const files: Record<string, string> = {
      [model]:
        'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\n',
      [schemaFile]:
        'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("posts", {}, (t) => {\n    t.string("title");\n  });\n});\n',
    };
    const versions: Record<string, number> = { [model]: 1, [schemaFile]: 1 };
    const host = {
      getScriptFileNames: () => Object.keys(files),
      getScriptVersion: (f: string) => String(versions[f] ?? 0),
      getProjectVersion: () => String(versions[schemaFile]),
      getScriptSnapshot: (f: string) =>
        files[f] === undefined ? undefined : ts.ScriptSnapshot.fromString(files[f]),
      readFile: (f: string) => files[f],
    } as unknown as ts.LanguageServiceHost;
    init({ typescript: ts }).create({
      languageService: {} as ts.LanguageService,
      languageServiceHost: host,
      project: { getCurrentDirectory: () => "/app" },
      config: {},
    });
    expect(host.getProjectVersion!()).toBe("1+models");
    const before = host.getScriptVersion(model);
    const text = (): string => {
      const snap = host.getScriptSnapshot(model)!;
      return snap.getText(0, snap.getLength());
    };
    expect(text()).toContain("get title()");
    files[schemaFile] = files[schemaFile].replace('t.string("title")', 't.string("headline")');
    versions[schemaFile] = 2;
    expect(host.getScriptVersion(model)).not.toBe(before);
    expect(text()).toContain("get headline()");
    expect(text()).not.toContain("get title()");
  });

  it("re-types a subclass after its parent's state machine changes in another file", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    const car = `${root}/app/models/car.ts`;
    const vehicle = `${root}/app/models/vehicle.ts`;
    const files: Record<string, string> = {
      [`${root}/app/models/application-record.ts`]:
        'import { Base } from "@blazetrails/activerecord";\nexport class ApplicationRecord extends Base {}\n',
      [vehicle]:
        'import { ApplicationRecord } from "./application-record.js";\nexport default class Vehicle extends ApplicationRecord {\n  static {\n    this.stateMachine("status", { namespace: "n" }, (m) => { m.event("e"); });\n  }\n}\n',
      [car]:
        'import Vehicle from "#models/vehicle.js";\nexport class Car extends Vehicle {\n  static {\n    this.stateMachine((m) => { m.event("f"); });\n  }\n}\n',
    };
    const versions: Record<string, number> = {};
    let edits = 0;
    const host = {
      getScriptFileNames: () => Object.keys(files),
      getScriptVersion: (f: string) => String(versions[f] ?? 0),
      getProjectVersion: () => String(edits),
      getScriptSnapshot: (f: string) =>
        files[f] === undefined ? undefined : ts.ScriptSnapshot.fromString(files[f]),
      readFile: (f: string) => files[f],
    } as unknown as ts.LanguageServiceHost;
    init({ typescript: ts }).create({
      languageService: {} as ts.LanguageService,
      languageServiceHost: host,
      project: { getCurrentDirectory: () => root },
      config: {},
    });
    const text = (): string => {
      const snap = host.getScriptSnapshot(car)!;
      return snap.getText(0, snap.getLength());
    };
    const before = host.getScriptVersion(car);
    expect(text()).toContain('name: "status"; namespace: "n"; action: "save"; state: never');
    files[vehicle] = files[vehicle].replace('"status", { namespace: "n" }', '"phase"');
    versions[vehicle] = ++edits;
    expect(host.getScriptVersion(car)).not.toBe(before);
    expect(text()).toContain('name: "phase"; action: "save"; state: never');
    files[`${root}/app/models/admin/vehicle.ts`] = files[vehicle].replace("./", "../");
    edits++;
    expect(text()).toContain("interface Car extends");
    expect(text()).not.toContain('name: "phase"');
  });

  it("types fixture accessors and a namespace's table prefix, and re-reads both", () => {
    const model = "/app/app/models/admin/post.ts";
    const helper = "/app/test/test-helper.ts";
    const files: Record<string, string> = {
      [model]:
        'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\n',
      [helper]:
        'import { TestCase } from "@blazetrails/activesupport/test-case";\nTestCase.fixtures(":all");\nexport const broken: number = "x";\n',
      "/app/db/schema.ts":
        'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("admin_posts", {}, (t) => {\n    t.string("title");\n  });\n});\n',
      "/app/test/fixtures/admin/posts.yml": "one:\n  title: t\n",
      "/app/test/fixtures/files/upload.yml": "ignored: 1\n",
      "/app/.trails/table-name-prefixes.generated.json": '{ "app/models/admin/post.ts": "admin_" }',
    };
    const versions: Record<string, number> = {};
    const edit = (f: string, text: string): void => {
      files[f] = text;
      versions[f] = (versions[f] ?? 0) + 1;
    };
    const host = {
      getScriptFileNames: () => [model, helper],
      getScriptVersion: (f: string) => String(versions[f] ?? 0),
      getScriptSnapshot: (f: string) =>
        files[f] === undefined ? undefined : ts.ScriptSnapshot.fromString(files[f]),
      readFile: (f: string) => files[f],
      readDirectory: (dir: string, extensions: string[]) =>
        Object.keys(files).filter(
          (f) => f.startsWith(`${dir}/`) && extensions.some((ext) => f.endsWith(ext)),
        ),
      getCurrentDirectory: () => "/app",
      getCompilationSettings: () => ({ noLib: true, noResolve: true }),
      getDefaultLibFileName: () => "/lib.d.ts",
      fileExists: (f: string) => files[f] !== undefined,
    } as unknown as ts.LanguageServiceHost;
    const service = init({ typescript: ts }).create({
      languageService: ts.createLanguageService(host),
      languageServiceHost: host,
      project: { getCurrentDirectory: () => "/app" },
      config: {},
    });
    const text = (f: string): string => {
      const snap = host.getScriptSnapshot(f)!;
      return snap.getText(0, snap.getLength());
    };
    expect(text(model)).toContain("get title()");
    expect(text(helper)).toMatch(/"admin_posts": __TrailsFixtureSetAccessor<.*, "one">;/u);
    expect(text(helper)).not.toContain("upload");
    const [broken] = service.getSemanticDiagnostics(helper).filter((d) => d.code === 2322);
    expect(broken.start).toBe(files[helper].indexOf("broken"));
    const names = service.getNavigationTree(helper).childItems?.map((item) => item.text);
    expect(names).toEqual(["broken", "TestCase"]);

    const before = host.getScriptVersion(helper);
    edit("/app/test/fixtures/admin/posts.yml", "one:\n  title: t\n\ntwo:\n  title: u\n");
    expect(host.getScriptVersion(helper)).not.toBe(before);
    expect(text(helper)).toContain('"one" | "two"');
    edit("/app/.trails/table-name-prefixes.generated.json", "{}");
    expect(text(model)).not.toContain("get title()");
  });

  it("types a datetime attribute with the application's timeZoneAwareAttributes, and re-reads it", () => {
    const model = "/app/app/models/post.ts";
    const application = "/app/config/application.ts";
    const files: Record<string, string> = {
      [model]:
        'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\n',
      "/app/db/schema.ts":
        'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("posts", {}, (t) => {\n    t.datetime("published_at");\n  });\n});\n',
      [application]: "export class Application extends Trails.Application {}\n",
    };
    const versions: Record<string, number> = {};
    const host = {
      getScriptFileNames: () => [model],
      getScriptVersion: (f: string) => String(versions[f] ?? 0),
      getScriptSnapshot: (f: string) =>
        files[f] === undefined ? undefined : ts.ScriptSnapshot.fromString(files[f]),
      readFile: (f: string) => files[f],
      readDirectory: (dir: string) => Object.keys(files).filter((f) => f.startsWith(`${dir}/`)),
    } as unknown as ts.LanguageServiceHost;
    init({ typescript: ts }).create({
      languageService: {} as ts.LanguageService,
      languageServiceHost: host,
      project: { getCurrentDirectory: () => "/app" },
      config: {},
    });
    const text = (): string => {
      const snap = host.getScriptSnapshot(model)!;
      return snap.getText(0, snap.getLength());
    };
    const built = (timeZoneAwareAttributes: boolean | undefined): string => {
      const schema = { path: "/app/db/schema.ts", text: files["/app/db/schema.ts"] };
      const models = new Map([[model, files[model]]]);
      return appModelsPlugin(ts, models, schema, undefined, {
        timeZoneAwareAttributes,
      }).virtualize(model, files[model])!.ts;
    };
    expect(built(true)).not.toBe(built(false));
    expect(built(true)).not.toBe(built(undefined));
    expect(text()).toBe(built(true));

    const version = host.getScriptVersion(model);
    files["/app/config/initializers/time-zone.ts"] =
      "ActiveRecord.Base.timeZoneAwareAttributes = false;\n";
    expect(host.getScriptVersion(model)).not.toBe(version);
    expect(text()).toBe(built(false));
    files[application] += "config.activeRecord.timeZoneAwareTypes = [];\n";
    versions[application] = 1;
    expect(text()).toBe(built(undefined));
    delete files[application];
    expect(text()).toBe(built(undefined));
  });

  it("re-reads a prefix file and a fixture created after the project loaded", () => {
    const model = "/app/app/models/admin/post.ts";
    const helper = "/app/test/test-helper.ts";
    const files: Record<string, string> = {
      [model]:
        'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\n',
      [helper]: 'TestCase.fixtures(":all");\n',
      "/app/db/schema.ts":
        'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("admin_posts", {}, (t) => {\n    t.string("title");\n  });\n});\n',
    };
    const host = {
      getScriptFileNames: () => [model, helper],
      getScriptVersion: () => "1",
      getProjectVersion: () => String(version),
      getScriptSnapshot: (f: string) =>
        files[f] === undefined ? undefined : ts.ScriptSnapshot.fromString(files[f]),
      readDirectory: () => [],
    } as unknown as ts.LanguageServiceHost;
    let version = 1;
    const watching = new Map<string, () => void>();
    const watch = (path: string, changed: () => void): ts.FileWatcher => {
      watching.set(path, changed);
      return { close: () => watching.delete(path) };
    };
    let refreshed = 0;
    let disposed = false;
    const service = init({ typescript: ts }).create({
      languageService: { dispose: () => (disposed = true) } as unknown as ts.LanguageService,
      languageServiceHost: host,
      serverHost: {
        readDirectory: (dir: string) => Object.keys(files).filter((f) => f.startsWith(`${dir}/`)),
        watchFile: (path: string, changed: () => void, interval?: number) => {
          expect(interval).toBeTypeOf("number");
          return watch(path, changed);
        },
        watchDirectory: watch,
      } as unknown as ts.server.ServerHost,
      project: {
        getCurrentDirectory: () => "/app",
        markAsDirty: () => version++,
        refreshDiagnostics: () => refreshed++,
      },
      config: {},
    });
    const text = (f: string): string => {
      const snap = host.getScriptSnapshot(f)!;
      return snap.getText(0, snap.getLength());
    };
    expect(text(model)).not.toContain("get title()");
    expect(text(helper)).toBe(files[helper]);

    const loaded = host.getProjectVersion!();
    files["/app/.trails/table-name-prefixes.generated.json"] =
      '{ "app/models/admin/post.ts": "admin_" }';
    watching.get("/app/.trails/table-name-prefixes.generated.json")!();
    expect(host.getProjectVersion!()).not.toBe(loaded);
    expect(text(model)).toContain("get title()");
    files["/app/test/fixtures/admin/posts.yml"] = "one:\n  title: t\n";
    watching.get("/app/test/fixtures")!();
    expect(text(helper)).toContain('"admin_posts"');
    expect(refreshed).toBe(2);

    service.dispose();
    expect([...watching.keys()]).toEqual([]);
    expect(disposed).toBe(true);
  });

  it("maps a file rename's edit below the inserted declarations to the source", () => {
    const model = "/app/app/models/post.ts";
    const files: Record<string, string> = {
      [model]:
        'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\nexport { Name } from "./name.ts";\n',
      "/app/app/models/name.ts": "export class Name {}\n",
      "/app/db/schema.ts":
        'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("posts", {}, (t) => {\n    t.string("title");\n  });\n});\n',
    };
    const host = {
      getScriptFileNames: () => [model, "/app/app/models/name.ts"],
      getScriptVersion: () => "1",
      getScriptSnapshot: (f: string) =>
        files[f] === undefined ? undefined : ts.ScriptSnapshot.fromString(files[f]),
      readFile: (f: string) => files[f],
      getCurrentDirectory: () => "/app",
      getCompilationSettings: () => ({ noLib: true, allowImportingTsExtensions: true }),
      getDefaultLibFileName: () => "/lib.d.ts",
      fileExists: (f: string) => files[f] !== undefined,
    } as unknown as ts.LanguageServiceHost;
    const service = init({ typescript: ts }).create({
      languageService: ts.createLanguageService(host),
      languageServiceHost: host,
      project: { getCurrentDirectory: () => "/app" },
      config: {},
    });
    const edits = service.getEditsForFileRename(
      "/app/app/models/name.ts",
      "/app/app/models/title.ts",
      ts.getDefaultFormatCodeSettings("\n"),
      {},
    );
    expect(host.getScriptSnapshot(model)!.getLength()).toBeGreaterThan(files[model].length);
    expect(edits.map((e) => [e.fileName, e.textChanges])).toEqual([
      [
        model,
        [
          {
            span: { start: files[model].indexOf("./name.ts"), length: "./name.ts".length },
            newText: "./title.ts",
          },
        ],
      ],
    ]);
  });

  it("reads a model extending an aliased Base and ignores extends clauses in strings", () => {
    const files = new Map([
      [
        "/app/app/models/post.ts",
        'import { Base as Record } from "@blazetrails/activerecord";\nexport class Post extends Record {}\nconst note = "class Fake extends Base {}";\n',
      ],
    ]);
    const plugin = appModelsPlugin(ts, files);
    expect([...plugin.models]).toEqual(["/app/app/models/post.ts"]);
  });

  it("writes a default import for a default-exported association target", () => {
    const files = new Map([
      [
        "/app/app/models/post.ts",
        'import { Base } from "@blazetrails/activerecord";\nexport default class Post extends Base {}\n',
      ],
      [
        "/app/app/models/comment.ts",
        'import { Base } from "@blazetrails/activerecord";\nexport class Comment extends Base {\n  static {\n    this.belongsTo("post");\n  }\n}\n',
      ],
    ]);
    const plugin = appModelsPlugin(ts, files);
    const text = plugin.virtualize(
      "/app/app/models/comment.ts",
      files.get("/app/app/models/comment.ts")!,
    )?.ts;
    expect(text).toContain('import type Post from "./post.js";');
  });

  it("resolves an association named after its owner to the top-level model", () => {
    const model = (body: string, name = "Author"): string =>
      `import { Base } from "@blazetrails/activerecord";\nexport class ${name} extends Base {\n  static {\n    ${body}\n  }\n}\n`;
    const author = "/app/app/models/admin/author.ts";
    const user = "/app/app/models/admin/user.ts";
    const nested = "/app/app/models/admin/super/editor.ts";
    const critic = "/shop/app/models/blog/super/critic.ts";
    const files = new Map([
      ["/app/app/models/author.ts", model('this.attribute("name", "string");')],
      [author, model('this.belongsTo("author");')],
      [nested, model('this.belongsTo("editor");', "Editor")],
      ["/app/app/models/admin/editor.ts", model("", "Editor")],
      [critic, model('this.belongsTo("critic");', "Critic")],
      ["/shop/app/models/blog/critic.ts", model("", "Critic")],
      [user, model('this.belongsTo("user");', "User")],
    ]);
    const plugin = appModelsPlugin(ts, files);
    expect(plugin.virtualize(author, files.get(author)!)!.ts).toContain(
      'get author(): import("../author.js").Author | null |',
    );
    expect(plugin.virtualize(user, files.get(user)!)!.ts).toContain("get user(): User | null |");
    expect(plugin.virtualize(nested, files.get(nested)!)!.ts).toContain(
      "get editor(): Editor | null |",
    );
    expect(plugin.virtualize(critic, files.get(critic)!)!.ts).toContain(
      "get critic(): Critic | null |",
    );
  });

  it.each([
    [
      "app/models/admin/author.ts",
      ["app/models/author.ts", "engines/blog/app/models/blog/author.ts"],
      'import("../author.js").Author',
    ],
    ["app/active-record/admin/author.ts", ["app/active-record/admin/x/author.ts"], "Author"],
    ["app/active-record/admin/x/author.ts", ["app/active-record/admin/author.ts"], "Author"],
    [
      "app/models/admin/author.ts",
      ["app/active-record/author.ts"],
      'import("../../active-record/author.js").Author',
    ],
  ])("finds the model %s names after itself beside %j", (author, others, type) => {
    const source =
      'import { Base } from "@blazetrails/activerecord";\nexport class Author extends Base {\n  static {\n    this.belongsTo("author");\n  }\n}\n';
    const files = new Map([author, ...others].map((file) => [`/app/${file}`, source]));
    const plugin = appModelsPlugin(ts, files, undefined, undefined, { root: "/app" });
    expect(plugin.virtualize(`/app/${author}`, source)!.ts).toContain(
      `get author(): ${type} | null |`,
    );
  });

  it("virtualizes every electron-writebook model the same under TypeScript 5 and 7", () => {
    const app = new URL("../../../../examples/electron-writebook/", import.meta.url).pathname;
    const files = new Map(
      ts.sys.readDirectory(`${app}app/models`, [".ts"]).map((f) => [f, ts.sys.readFile(f)!]),
    );
    const schema = { path: `${app}db/schema.ts`, text: ts.sys.readFile(`${app}db/schema.ts`)! };
    const ts5 = appModelsPlugin(ts, files, schema);
    const modelKeys = new Set<string>();
    for (const file of ts5.models) {
      for (const m of files.get(file)!.matchAll(/\bclass\s+(\w+)/gu)) {
        modelKeys.add(`${file}#${m[1]}`);
      }
    }
    const ts7 = createArModelsPlugin({
      modelKeys,
      modelRegistry: modelKeys,
      schemaColumnsByTable: parseSchemaTs(schema.text, schema.path),
      inheritedStateMachines: ts5.stateMachines,
    });
    expect(ts5.models.size).toBe(11);
    for (const file of ts5.models) {
      expect(ts5.virtualize(file, files.get(file)!)?.ts).toBe(
        ts7.virtualize(file, files.get(file)!)?.ts,
      );
    }
  });
});

describe("activerecord-cli ts-plugin registry", () => {
  it("virtualizes only the model beside a controller, a job and a mailer", () => {
    const record = 'import { ApplicationRecord } from "./application-record.js";\n';
    const files = new Map([
      [
        "/app/app/controllers/application-controller.ts",
        'import { ActionController } from "@blazetrails/actionpack";\nexport class ApplicationController extends ActionController.Base {}\n',
      ],
      [
        "/app/app/jobs/application-job.ts",
        'import { ActiveJob } from "@blazetrails/activejob";\nexport class ApplicationJob extends ActiveJob.Base {}\n',
      ],
      [
        "/app/app/mailers/application-mailer.ts",
        'import { Base } from "@blazetrails/actionmailer";\nexport class ApplicationMailer extends Base {}\n',
      ],
      ["/app/lib/base.ts", "export class Base {}\nexport class Plain extends Base {}\n"],
      [
        "/app/app/models/application-record.ts",
        'import { ActiveRecord } from "@blazetrails/activerecord";\nexport class ApplicationRecord extends ActiveRecord.Base {}\n',
      ],
      ["/app/app/models/post.ts", `${record}export class Post extends ApplicationRecord {}\n`],
    ]);
    const schema = {
      path: "/app/db/schema.ts",
      text: 'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("posts", {}, (t) => {\n    t.string("title");\n  });\n});\n',
    };
    const plugin = appModelsPlugin(ts, files, schema);
    expect([...plugin.models].sort()).toEqual([
      "/app/app/models/application-record.ts",
      "/app/app/models/post.ts",
    ]);
    const virtualized = [...files].filter(([file, text]) => plugin.virtualize(file, text) !== null);
    expect(virtualized.map(([file]) => file)).toEqual([
      "/app/app/models/application-record.ts",
      "/app/app/models/post.ts",
    ]);
  });

  it("follows a re-export of activerecord's Base through an app file", () => {
    const post = (from: string, name = "Base"): string =>
      `import { ${name} } from "${from}";\nexport class Post extends ${name} {}\n`;
    const files = new Map([
      ["/app/app/models/base.ts", 'export { Base } from "@blazetrails/activerecord";\n'],
      ["/app/app/models/named/post.ts", post("../base.js")],
      ["/app/app/models/index.ts", 'export * from "./base.js";\n'],
      ["/app/app/models/star/post.ts", post("../index.js")],
      [
        "/app/app/models/record.ts",
        'import { Base } from "@blazetrails/activerecord";\nexport { Base as Record };\n',
      ],
      ["/app/app/models/chained/post.ts", post("../record.js", "Record")],
      ["/app/app/jobs/base.ts", 'export { Base } from "@blazetrails/activejob";\n'],
      ["/app/app/jobs/post.ts", post("./base.js")],
      ["/app/lib/base.ts", 'export { Base } from "some-orm";\n'],
      ["/app/lib/post.ts", post("./base.js")],
    ]);
    const schema = {
      path: "/app/db/schema.ts",
      text: 'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("posts", {}, (t) => {\n    t.string("title");\n  });\n});\n',
    };
    const plugin = appModelsPlugin(ts, files, schema);
    const models = [
      "/app/app/models/chained/post.ts",
      "/app/app/models/named/post.ts",
      "/app/app/models/star/post.ts",
    ];
    expect([...plugin.models].sort()).toEqual(models);
    for (const file of models) {
      expect(plugin.virtualize(file, files.get(file)!)?.ts).toContain("get title()");
    }
    expect(plugin.virtualize("/app/app/jobs/post.ts", files.get("/app/app/jobs/post.ts")!)).toBe(
      null,
    );
  });

  it("gives declarations only to the model when a file also extends a non-model Base", () => {
    const files = new Map([
      ["/app/lib/base.ts", "export class Base {}\n"],
      [
        "/app/app/models/post.ts",
        'import { Base as Record } from "@blazetrails/activerecord";\nimport { Base } from "../../lib/base.js";\nexport class Post extends Record {}\nexport class Plain extends Base {}\n',
      ],
    ]);
    const schema = {
      path: "/app/db/schema.ts",
      text: 'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("posts", {}, (t) => {\n    t.string("title");\n  });\n  await ctx.createTable("plains", {}, (t) => {\n    t.string("name");\n  });\n});\n',
    };
    const plugin = appModelsPlugin(ts, files, schema);
    const text = plugin.virtualize(
      "/app/app/models/post.ts",
      files.get("/app/app/models/post.ts")!,
    )!.ts;
    expect(text).toContain("get title()");
    expect(text).not.toContain("get name()");
  });

  it("leaves a file whose only model is nested in a function unvirtualized", () => {
    const files = new Map([
      [
        "/app/test/post.ts",
        'import { Base } from "@blazetrails/activerecord";\nexport function build() {\n  class Post extends Base {}\n  return Post;\n}\n',
      ],
    ]);
    const schema = {
      path: "/app/db/schema.ts",
      text: 'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("posts", {}, (t) => {\n    t.string("title");\n  });\n});\n',
    };
    const plugin = appModelsPlugin(ts, files, schema);
    expect([...plugin.models]).toEqual([]);
    expect(plugin.virtualize("/app/test/post.ts", files.get("/app/test/post.ts")!)).toBe(null);
  });

  it("keeps both files when two declare a model class of the same name", () => {
    const files = new Map([
      [
        "/app/app/models/admin/post.ts",
        'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\n',
      ],
      [
        "/app/app/models/post.ts",
        'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\n',
      ],
      ["/app/lib/post.ts", "export class Post extends Helper {}\n"],
    ]);
    expect([...appModelsPlugin(ts, files).models].sort()).toEqual([
      "/app/app/models/admin/post.ts",
      "/app/app/models/post.ts",
    ]);
  });
});

describe("activerecord-cli ts-plugin positions", () => {
  const user = `${app}/app/models/user.ts`;
  const userText = `${ts.sys
    .readFile(user)!
    .replace(
      "extends ApplicationRecord {\n",
      "extends ApplicationRecord {\n  declare nickname: string;\n",
    )}export const broken: number = "x";\nexport const   spaced = 1;\nexport const fixed = brokn;\n// TODO: later\nexport function callee(): number {\n  return [1].length;\n}\nexport const caller = (): number => callee();\nexport type Attrs = HashWithIndiff;\nexport const favorite = () => Follow;\nexport const follower = () => Follo;\nexport const signIn = (user: User): string | null => user.login;\nexport type Kinds = [FollowKind, TweetKind];\n`;

  function service(): ts.LanguageService {
    const roots = [...ts.sys.readDirectory(`${app}/app/models`, [".ts"]), `${app}/db/schema.ts`];
    const read = (f: string) => {
      const kind = /\/models\/(follow|tweet)\.ts$/u.exec(f)?.[1];
      if (kind === undefined) return f === user ? userText : ts.sys.readFile(f);
      const name = kind === "follow" ? "FollowKind" : "TweetKind";
      return `${ts.sys.readFile(f)}export type ${name} = "a";\n`;
    };
    const host: ts.LanguageServiceHost = {
      getScriptFileNames: () => roots,
      getScriptVersion: () => "1",
      getScriptSnapshot: (f) => {
        const text = read(f);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
      },
      getCurrentDirectory: () => app,
      getCompilationSettings: () => ({
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
        target: ts.ScriptTarget.ESNext,
        allowImportingTsExtensions: true,
        noEmit: true,
        strict: true,
      }),
      getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
      fileExists: ts.sys.fileExists,
      readFile: read,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
      realpath: ts.sys.realpath,
    };
    return init({ typescript: ts }).create({
      languageService: ts.createLanguageService(host),
      languageServiceHost: host,
      project: { getCurrentDirectory: () => app },
      config: {},
    });
  }

  const unvirtualized = (fileName: string, text: string): ts.LanguageService =>
    ts.createLanguageService({
      getScriptFileNames: () => [fileName],
      getScriptVersion: () => "1",
      getScriptSnapshot: () => ts.ScriptSnapshot.fromString(text),
      getCurrentDirectory: () => app,
      getCompilationSettings: () => ({ noLib: true, noResolve: true }),
      getDefaultLibFileName: () => "/lib.d.ts",
      fileExists: () => false,
      readFile: () => undefined,
    });

  let ls: ts.LanguageService;
  beforeAll(() => {
    ls = service();
    ls.getSemanticDiagnostics(user);
  }, 60_000);

  it("reports a diagnostic and quick info below the inserted declarations at the source line", () => {
    const broken = ls
      .getSemanticDiagnostics(user)
      .find((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n").includes("not assignable"));
    expect(broken?.start).toBe(userText.indexOf("broken"));
    const position = userText.indexOf("validatesUniquenessOf");
    const info = ls.getQuickInfoAtPosition(user, position);
    expect(ts.displayPartsToString(info?.displayParts)).toContain("validatesUniquenessOf");
    expect(info?.textSpan.start).toBe(position);
    const boundary = userText.indexOf("nickname");
    expect(ls.getQuickInfoAtPosition(user, boundary)?.textSpan.start).toBe(boundary);
    const renames = ls.findRenameLocations(user, userText.indexOf("broken"), false, false, {});
    expect(renames?.map((r) => r.textSpan.start)).toEqual([userText.indexOf("broken")]);
  });

  it("maps a formatting edit and a code fix below the inserted declarations to the source", () => {
    const options = ts.getDefaultFormatCodeSettings("\n");
    const spaced = userText.indexOf("   spaced");
    const edits = ls.getFormattingEditsForDocument(user, options);
    expect(edits).toContainEqual({ span: { start: spaced, length: 3 }, newText: " " });
    expect(edits.every((e) => e.span.start + e.span.length <= userText.length)).toBe(true);
    expect(
      ls.getFormattingEditsForRange(user, spaced, spaced + "   spaced = 1;".length, options),
    ).toEqual([{ span: { start: spaced, length: 3 }, newText: " " }]);

    const brokn = userText.indexOf("brokn");
    const fixes = ls.getCodeFixesAtPosition(user, brokn, brokn + 5, [2552], options, {});
    expect(fixes.map((f) => f.changes[0].textChanges)).toContainEqual([
      { span: { start: brokn, length: 5 }, newText: "broken" },
    ]);

    const tree = ls.getNavigationTree(user);
    const names = (item: ts.NavigationTree): string[] => [
      item.text,
      ...(item.childItems ?? []).flatMap(names),
    ];
    expect(names(tree)).toContain("nickname");
    const within = (item: ts.NavigationTree): boolean =>
      item.spans.every((s) => s.start + s.length <= userText.length) &&
      (item.childItems ?? []).every(within);
    expect(within(tree)).toBe(true);
    const klass = tree.childItems?.find((c) => c.text === "User");
    expect(klass?.nameSpan?.start).toBe(userText.indexOf("User extends ApplicationRecord"));
    const all = { start: 0, length: userText.length };
    const { spans } = ls.getEncodedSyntacticClassifications(user, all);
    const starts = spans.filter((_, i) => i % 3 === 0);
    expect(starts).toContain(brokn);
    expect(starts.every((start) => start <= userText.length)).toBe(true);
  });

  it("maps organized imports, symbol search and inlay hints to the source", () => {
    const options = ts.getDefaultFormatCodeSettings("\n");
    const source = (edits: readonly ts.FileTextChanges[]): string[] =>
      edits
        .filter((e) => e.fileName === user)
        .flatMap((e) => e.textChanges)
        .map(({ span }) => userText.slice(span.start, span.start + span.length));
    const organized = source(ls.organizeImports({ type: "file", fileName: user }, options, {}));
    expect(organized.length).toBeGreaterThan(0);
    for (const text of organized) expect(text).toMatch(/^import /u);

    const items = ls.getNavigateToItems("spaced", undefined, user);
    expect(items.map((item) => item.textSpan.start)).toEqual([userText.indexOf("spaced")]);

    const hints = ls.provideInlayHints(
      user,
      { start: 0, length: userText.length },
      { includeInlayVariableTypeHints: true },
    );
    expect(hints.map((hint) => hint.position)).toContain(
      userText.indexOf("fixed =") + "fixed".length,
    );
    expect(hints.every((hint) => hint.position <= userText.length)).toBe(true);
  });

  it("maps smart selection, brace matching and the call hierarchy to the source", () => {
    const at = (text: string): number => userText.indexOf(text);
    const source = ({ start, length }: ts.TextSpan): string =>
      userText.slice(start, start + length);
    const ranges: string[] = [];
    let range: ts.SelectionRange | undefined = ls.getSmartSelectionRange(user, at("callee()"));
    for (; range !== undefined; range = range.parent) ranges.push(source(range.textSpan));
    expect(ranges[0]).toBe("callee");
    expect(ranges).toContain("export function callee(): number {\n  return [1].length;\n}");
    expect(ranges.at(-1)).toBe(userText);

    const open = at("[1].length");
    expect(ls.getBraceMatchingAtPosition(user, open).map((s) => s.start)).toEqual([open, open + 2]);

    const callee = [ls.prepareCallHierarchy(user, at("callee()"))].flat();
    expect(callee.map((item) => item && source(item.selectionSpan))).toEqual(["callee"]);
    const incoming = ls.provideCallHierarchyIncomingCalls(user, at("callee()"));
    expect(incoming.map(({ from }) => source(from.selectionSpan))).toEqual(["caller"]);
    expect(incoming.flatMap(({ fromSpans }) => fromSpans.map((s) => s.start))).toEqual([
      userText.lastIndexOf("callee()"),
    ]);
    const outgoing = ls.provideCallHierarchyOutgoingCalls(user, at("caller ="));
    expect(outgoing.map(({ to }) => source(to.selectionSpan))).toEqual(["callee"]);
    expect(outgoing.flatMap(({ fromSpans }) => fromSpans.map((s) => s.start))).toEqual([
      userText.lastIndexOf("callee()"),
    ]);
  });

  it("maps file references to the source of a model that imports the file", () => {
    const record = `${app}/app/models/application-record.ts`;
    const references = ls.getFileReferences(record).filter((r) => r.fileName === user);
    expect(references).toHaveLength(1);
    const { start, length } = references[0].textSpan;
    expect(userText.slice(start, start + length)).toContain("application-record.ts");
  });

  it("leaves out a file reference that only an inserted import makes", () => {
    const references = ls.getFileReferences(`${app}/app/models/tweet.ts`);
    expect(references.filter((r) => r.fileName === user)).toEqual([]);
  });

  it("maps the edits of an auto-import completion below the inserted declarations", () => {
    const at = userText.indexOf("HashWithIndiff;") + "HashWithIndiff".length;
    const preferences = { includeCompletionsForModuleExports: true };
    const entry = ls
      .getCompletionsAtPosition(user, at, preferences)!
      .entries.find((e) => e.name === "HashWithIndifferentAccess")!;
    const details = ls.getCompletionEntryDetails(
      user,
      at,
      entry.name,
      {},
      entry.source,
      preferences,
      entry.data,
    );
    const [{ span, newText }] = details!.codeActions![0].changes[0].textChanges;
    expect(newText).toMatch(/^import \{ HashWithIndifferentAccess \} from "[^"]+";\n$/u);
    expect(span).toEqual({ start: userText.indexOf("\n\n") + 1, length: 0 });
  });

  it("maps classifications, spans and comments to the source", () => {
    const at = (text: string): number => userText.indexOf(text);
    const source = ({ start, length }: ts.TextSpan): string =>
      userText.slice(start, start + length);
    const statement = "export const   spaced = 1;";
    const span = { start: at(statement), length: statement.length };
    for (const found of [
      ls.getSyntacticClassifications(user, span),
      ls.getSemanticClassifications(user, { start: 0, length: userText.length }),
    ]) {
      expect(found.length).toBeGreaterThan(0);
      for (const { textSpan } of found) expect(source(textSpan)).toMatch(/^(\S+|\S.*\S)$/u);
    }
    expect(source(ls.getBreakpointStatementAtPosition(user, at("spaced"))!)).toContain(
      "spaced = 1",
    );
    const dotted = at("[1].length") + 4;
    expect(source(ls.getNameOrDottedNameSpan(user, dotted, dotted)!)).toContain("length");
    expect(source(ls.getSpanOfEnclosingComment(user, at("TODO"), false)!)).toBe("// TODO: later");
    const todos = ls.getTodoComments(user, [{ text: "TODO", priority: 0 }]);
    expect(todos.map((todo) => todo.position)).toEqual([at("TODO")]);
    const lines = userText.slice(0, at("spaced")).split("\n");
    expect(ls.toLineColumnOffset!(user, at("spaced"))).toEqual({
      line: lines.length - 1,
      character: lines.at(-1)!.length,
    });
    const bar = ls.getNavigationBarItems(user).flatMap((item) => [item, ...item.childItems]);
    expect(
      bar.filter((item) => item.text === "callee").flatMap((i) => i.spans.map(source)),
    ).toEqual(
      expect.arrayContaining(["export function callee(): number {\n  return [1].length;\n}"]),
    );

    const selected = { pos: at("export const   spaced"), end: at("1;\nexport const fixed") };
    expect(ls.toggleLineComment(user, selected).map((e) => e.span.start)).toEqual([selected.pos]);
    expect(ls.commentSelection(user, selected).map((e) => e.span.start)).toEqual([
      selected.pos,
      selected.end,
    ]);
    expect(ls.toggleMultilineComment(user, selected).map((e) => e.span.start)).toEqual([
      selected.pos,
      selected.end,
    ]);
    const todo = at("// TODO");
    expect(ls.uncommentSelection(user, { pos: todo, end: todo + 5 })).toEqual([
      { span: { start: todo, length: 2 }, newText: "" },
    ]);
  });

  const followImport = {
    span: { start: userText.indexOf("\n\n") + 1, length: 0 },
    newText: 'import { Follow } from "./follow.ts";\n',
  };

  it("adds a value import for a completed model that only an inserted import names", () => {
    const at = userText.indexOf("Follo;") + "Follo".length;
    const preferences = { includeCompletionsForModuleExports: true };
    const entry = ls
      .getCompletionsAtPosition(user, at, preferences)!
      .entries.find((e) => e.name === "Follow" && e.hasAction)!;
    const details = ls.getCompletionEntryDetails(
      user,
      at,
      entry.name,
      {},
      entry.source,
      preferences,
      entry.data,
    );
    expect(details!.codeActions).toEqual([
      {
        description: 'Add import from "./follow.ts"',
        changes: [{ fileName: user, textChanges: [followImport] }],
      },
    ]);
  });

  it("adds a value import in the code fix for a model that only an inserted import names", () => {
    const at = userText.indexOf("Follow;");
    const [error] = ls.getSemanticDiagnostics(user).filter((d) => d.start === at);
    expect(error.code).toBe(1361);
    const options = ts.getDefaultFormatCodeSettings("\n");
    const fixes = ls.getCodeFixesAtPosition(user, at, at + 6, [error.code], options, {});
    expect(fixes.map(({ description, changes }) => ({ description, changes }))).toEqual([
      {
        description: 'Add import from "./follow.ts"',
        changes: [{ fileName: user, textChanges: [followImport] }],
      },
    ]);
  });

  it("adds an import for each inserted line that a fix-all edits", () => {
    const at = userText.indexOf("FollowKind");
    const options = ts.getDefaultFormatCodeSettings("\n");
    const [fix] = ls.getCodeFixesAtPosition(user, at, at + 10, [2304], options, {});
    const scope = { type: "file", fileName: user } as const;
    const { changes } = ls.getCombinedCodeFix(scope, "fixMissingImport", options, {});
    expect(fix.description).toBe('Add import from "./follow.ts"');
    expect(changes[0].textChanges.map((c) => c.newText).sort()).toEqual([
      'import { type FollowKind } from "./follow.ts";\n',
      'import { type TweetKind } from "./tweet.ts";\n',
    ]);
  });

  it("leaves a call hierarchy item that only inserted text holds out", () => {
    const at = (text: string): number => userText.indexOf(text);
    expect(ls.prepareCallHierarchy(user, at("user.login") + "user.".length)).toBeUndefined();
    expect(ls.provideCallHierarchyOutgoingCalls(user, at("signIn"))).toEqual([]);
  });

  it("answers indentation, doc comments and brace completion as the source does", () => {
    const options = { ...ts.getDefaultFormatCodeSettings("\n"), indentSize: 2 };
    const source = unvirtualized(user, userText);
    const body = userText.indexOf("return [1]");
    expect(source.getIndentationAtPosition(user, body, options)).toBe(2);
    expect(ls.getIndentationAtPosition(user, body, options)).toBe(2);

    const callee = userText.indexOf("export function callee");
    const template = source.getDocCommentTemplateAtPosition(user, callee, {})!;
    expect(template.newText).toBe("/** */");
    expect(ls.getDocCommentTemplateAtPosition(user, callee, {})).toEqual(template);

    const string = userText.indexOf('"x";\n') + 1;
    expect(ls.isValidBraceCompletionAtPosition(user, string, 123)).toBe(false);
    expect(ls.isValidBraceCompletionAtPosition(user, body, 123)).toBe(true);
  });

  it("maps a move-to-file below the inserted declarations", () => {
    const callee = userText.indexOf("export function callee");
    const moved = { pos: callee, end: userText.indexOf("export const caller") - 1 };
    const { newFileName, files } = ls.getMoveToRefactoringFileSuggestions(user, moved, {});
    expect(newFileName).toBe(`${app}/app/models/callee.ts`);
    expect(files).toContain(`${app}/app/models/tweet.ts`);

    const comment = userText.indexOf("// TODO: later");
    expect(ls.preparePasteEditsForFile(user, [{ pos: comment, end: comment + 9 }])).toBe(false);
    const caller = { pos: moved.end + 1, end: userText.indexOf("export type Attrs") };
    expect(ls.preparePasteEditsForFile(user, [caller])).toBe(true);
  });

  it("maps a paste below the inserted declarations and leaves the model's text as it was", () => {
    const options = ts.getDefaultFormatCodeSettings("\n");
    const callee = userText.indexOf("export function callee");
    const rows = "export const rows = new HashWithIndifferentAccess();\n";
    const { edits } = ls.getPasteEdits(
      {
        targetFile: user,
        pastedText: [rows],
        pasteLocations: [{ pos: callee, end: callee }],
        copiedFrom: undefined,
        preferences: {},
      },
      options,
    );
    expect(edits.map((e) => [e.fileName, e.textChanges])).toEqual([
      [
        user,
        [
          {
            span: { start: userText.indexOf("\n\n") + 1, length: 0 },
            newText: expect.stringMatching(/^import \{ HashWithIndifferentAccess \} from /u),
          },
          { span: { start: callee, length: 0 }, newText: rows },
        ],
      ],
    ]);
    expect(ls.getSemanticDiagnostics(user).map((d) => d.start)).toContain(
      userText.indexOf("broken"),
    );

    const caller = {
      pos: userText.indexOf("export const caller"),
      end: userText.indexOf("export type Attrs"),
    };
    const tweet = `${app}/app/models/tweet.ts`;
    const tweetText = ts.sys.readFile(tweet)!;
    const pasted = ls.getPasteEdits(
      {
        targetFile: tweet,
        pastedText: [userText.slice(caller.pos, caller.end)],
        pasteLocations: [{ pos: tweetText.length, end: tweetText.length }],
        copiedFrom: { file: user, range: [caller] },
        preferences: {},
      },
      options,
    ).edits;
    expect(pasted.map((e) => e.fileName)).toEqual([tweet]);
    const [imported, body] = pasted[0].textChanges;
    expect(imported.newText).toBe('import { callee } from "./user.ts";\n');
    expect(tweetText.slice(0, imported.span.start)).toMatch(/;\n$/u);
    expect(body).toEqual({
      span: { start: tweetText.length, length: 0 },
      newText: userText.slice(caller.pos, caller.end),
    });
  });

  it("maps a closing tag and linked editing in a model's .tsx file", () => {
    const model = "/app/app/models/post.tsx";
    const text =
      'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\nexport const open = <div>;\n';
    const closed = text.replace("<div>;", "<div></div>;");
    const serviceFor = (source: string): ts.LanguageService => {
      const files: Record<string, string> = {
        [model]: source,
        "/app/db/schema.ts":
          'await Schema.get(8).define({ version: 1 }, async (ctx) => {\n  await ctx.createTable("posts", {}, (t) => {\n    t.string("title");\n  });\n});\n',
      };
      const host = {
        getScriptFileNames: () => [model],
        getScriptVersion: () => "1",
        getScriptSnapshot: (f: string) =>
          files[f] === undefined ? undefined : ts.ScriptSnapshot.fromString(files[f]),
        readFile: (f: string) => files[f],
        getCurrentDirectory: () => "/app",
        getCompilationSettings: () => ({ noLib: true, jsx: ts.JsxEmit.Preserve }),
        getDefaultLibFileName: () => "/lib.d.ts",
        fileExists: (f: string) => files[f] !== undefined,
      } as unknown as ts.LanguageServiceHost;
      const tsx = init({ typescript: ts }).create({
        languageService: ts.createLanguageService(host),
        languageServiceHost: host,
        project: { getCurrentDirectory: () => "/app" },
        config: {},
      });
      expect(host.getScriptSnapshot(model)!.getLength()).toBeGreaterThan(source.length);
      return tsx;
    };
    const tag = text.indexOf("<div>");
    expect(serviceFor(text).getJsxClosingTagAtPosition(model, tag + 5)).toEqual({
      newText: "</div>",
    });
    expect(serviceFor(closed).getLinkedEditingRangeAtPosition(model, tag + 2)?.ranges).toEqual([
      { start: tag + 1, length: 3 },
      { start: tag + 7, length: 3 },
    ]);
  });
});
