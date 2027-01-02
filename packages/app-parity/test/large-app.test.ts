import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  compareApp,
  extractRuby,
  main,
  openCache,
  readCalls,
  type ItemResult,
} from "../lib/app-compare.js";
import { classifyGems, loadGemRegistry } from "../lib/deps.js";
import { readGemOrder } from "../lib/gem-order.js";
import { resolveLevels, type LevelsConfig } from "../lib/levels.js";
import type { App } from "../lib/load-config.js";
import { looseLinks, plan } from "../lib/plan.js";
import type { LevelUses } from "../lib/readiness.js";
import type { Report } from "../lib/report.js";
import { scaffold } from "../lib/scaffold.js";
import { CONSIDERED } from "../lib/unread.js";

const ROOT = path.join(import.meta.dirname, "../../..");
const FIXTURES = path.join(import.meta.dirname, "fixtures");
const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;
const isBuilt = existsSync(path.join(ROOT, "packages/actionmailer/dist/index.d.ts"));

let dir: string, lines: string[];

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "app-parity-large-"));
  lines = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true });
});

async function appOf(files: Record<string, string>, config: LevelsConfig = {}): Promise<App> {
  for (const [file, source] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), source);
  }
  const roots = { rubyRoot: `${dir}/rails`, tsRoot: `${dir}/port` };
  return { name: "app", ...roots, levels: resolveLevels(config) };
}

async function itemsOf(app: App): Promise<ItemResult[]> {
  return (await compareApp(app, await extractRuby(app))).flatMap((r) => r.items);
}

describe.runIf(hasRuby)("a large app", () => {
  it.runIf(isBuilt)(
    "scaffolds the fixture app to files that type-check",
    async () => {
      await cp(path.join(FIXTURES, "large/rails"), `${dir}/rails`, { recursive: true });
      const paths = ["app/models/**", "engines/*/app/models/**"];
      const app = await appOf({}, { models: { paths }, other: { paths: ["engines/*/lib/**"] } });
      await mkdir(`${dir}/port/node_modules`, { recursive: true });
      await symlink(path.join(ROOT, "packages"), `${dir}/port/node_modules/@blazetrails`);
      expect(await scaffold(app, [])).toBe(0);
      const berthTaken = await readFile(`${dir}/port/app/errors/berth-taken.ts`, "utf8");
      expect(berthTaken).toContain("get message(): never");
      const tsconfig = `{ "extends": "${ROOT}/examples/electron-writebook/tsconfig.json",
      "compilerOptions": { "rootDir": ".", "types": [], "plugins": [] }, "include": ["app", "engines", "lib"] }`;
      await appOf({ "port/package.json": '{ "type": "module" }', "port/tsconfig.json": tsconfig });
      const args = ["exec", "tsc", "--noEmit", "--pretty", "false", "-p", `${dir}/port`];
      const tsc = spawnSync("pnpm", args, { cwd: ROOT, encoding: "utf8" });
      expect(tsc).toMatchObject({ status: 0, stdout: "" });
    },
    60_000,
  );

  it("counts each test of the port once", async () => {
    const app = await appOf({
      "rails/test/models/book_test.rb": `class BookTest < ActiveSupport::TestCase
  test("saves") { }; test("saves") { }; test("sells") { }; test("sells") { }
  def test_lends = 1
  def test_lends = 2
end
class PageTest < ActiveSupport::TestCase; def test_lends = 3; end`,
      "port/test/models/book.test.ts":
        'it.skip("saves", () => {}); it("saves", () => {}); it("sells", () => {}); it("lends", () => {});',
    });
    const items = await itemsOf(app);
    expect(items.map((i) => `${i.line} ${i.status} ${i.name}`).join(", ")).toBe(
      "2 matched saves, 2 skipped saves, 2 matched sells, 2 missing sells, 4 matched lends, 6 missing lends",
    );
  });

  it("reads the macros a hook calls on the class that includes it", async () => {
    const app = await appOf({
      "rails/app/models/concerns/priced.rb":
        "module Priced; def self.included(base); base.has_many :prices; base.scope :sold, -> { }; other.has_many :pages; has_many :leaves; end; end",
      "rails/app/models/concerns/shelved.rb":
        "module Shelved; extend ActiveSupport::Concern; included do |base|; base.belongs_to :shelf; base.class_exec { has_many :boxes }; other.has_many :pages; end; end",
      "rails/app/controllers/concerns/audited.rb":
        "module Audited; def self.included(base); base.before_action :audit; other.before_action :stray; base.class_eval do; before_action :classic; end; base.module_eval { |k| k.before_action :inner }; end; def self.inherited(k); before_action :late; k.has_many :odd; end; end",
      "rails/app/controllers/a_controller.rb":
        "class AController; with_options(only: :show) { |c| c.before_action :opted }; end",
    });
    const rows = Object.values(await extractRuby(app)).flatMap(({ models = {}, filters = [] }) => [
      ...Object.values(models).flatMap((own) => own.map((r) => `${r.macro} ${r.name}`)),
      ...filters.map((f) => `${f.macro} ${f.name}`),
    ]);
    expect(rows.sort().join(", ")).toBe(
      "before_action :audit, before_action :classic, before_action :inner, before_action :late, before_action :opted, belongs_to shelf, has_many boxes, has_many prices, scope sold",
    );
    await scaffold(app, []);
    await main(app, ["--json"]);
    const { models } = (JSON.parse(lines.at(-1)!) as Report).levels;
    expect(models!.items.map((i) => i.status)).toEqual(Array(5).fill("matched"));
  });

  it("counts a class with no item of its own", async () => {
    const ruby = `class Novel < Book; end
class Missing < Book; end
module Library; class Kind; end; class Lost < StandardError; end; end
module Names; extend ActiveSupport::Autoload; eager_autoload { autoload :H }; autoload :G, "g"; LIST = [].freeze; private_constant :LIST; end
class Shape; end
class Poem < Book; belongs_to :author; end
class Shelf; def books = []; end`;
    const port = `export const Novel = class {};
export type Shape = { size: number };
export enum LibraryKind { A }
export interface Lost {}
export class Shelf { books() {} }`;
    const app = await appOf({
      "rails/app/models/novel.rb": ruby,
      "port/app/models/novel.ts": port,
      "rails/app/jobs/application_job.rb": "class ApplicationJob < ActiveJob::Base; end",
      "rails/app/controllers/a_controller.rb":
        "class AController < ActionController::Base; before_action :b; end",
    });
    const items = await itemsOf(app);
    const classes = items.filter((i) => i.kind === "class").map((i) => `${i.name} ${i.status}`);
    expect(classes.sort()).toEqual([
      ...["ApplicationJob missing", "Library::Kind matched", "Library::Lost matched"],
      ...["Missing missing", "Novel matched", "Shape matched"],
    ]);
    await main(app, ["--missing"]);
    expect(lines).toContainEqual(expect.stringContaining("classes 4/5"));
    await main({ ...app, surfaces: ["api"] }, ["--missing"]);
    expect(lines).toContainEqual(expect.stringContaining("- Poem ("));
  });

  it("reads a class held in a static member", async () => {
    const ruby = `class BookPolicy < ApplicationPolicy; def show? = true
  class Scope < ApplicationPolicy::Scope; def resolve = scope.all
    class Inner; def deep = 1; end; end; end`;
    const statuses = async (port: string): Promise<string> => {
      const app = await appOf({
        "rails/app/policies/book_policy.rb": ruby,
        "port/app/policies/book-policy.ts": port,
      });
      return (await itemsOf(app)).map((i) => i.status).join(" ");
    };
    const policy = (body: string, rest = "") =>
      `export class BookPolicy extends ApplicationPolicy { isShow() {} ${body} }\n${rest}`;
    const scope = "resolve() {} static Inner = class { deep() {} };";
    const all = "matched matched matched";
    expect(await statuses(policy(`static Scope = class extends A.Scope { ${scope} };`))).toBe(all);
    const seated = policy("", `class S { ${scope} } constSet(BookPolicy, "Scope", S);`);
    expect(await statuses(seated)).toBe(all);
    expect(await statuses(policy("", "export class Scope { resolve() {} deep() {} }"))).toMatch(
      /^matched matched/,
    );
    expect(await statuses(policy(""))).toBe("matched missing missing");
  });

  it("names each file and method it does not read", async () => {
    const unread = [".tools/a.rb", "a.rb", "db/seeds.rb", "lib/a.rake", "config/puma.rb"];
    unread.push("config/storage.yml", "config/locales/admin/en.yml", "engines/pay/lib/pay.rb");
    const ignored = CONSIDERED.except.map((name) => `${name}/a.rb`);
    const read = ["spec/support/a.rb", "config/database.yml", "Gemfile", "app/assets/a.js"];
    const files = [...unread, ...ignored, ...read].map((file) => [`rails/${file}`, ""]);
    const app = await appOf({
      ...Object.fromEntries(files),
      "rails/app/models/a.rb": "class A\n  def to_h = {}\n  def ==(o) = true\n  def a = 1\nend",
    });
    await main(app, ["--missing"]);
    expect(lines.slice(lines.findIndex((l) => l.startsWith("app unread")))).toEqual([
      "app unread files: 8 (.tools 1, . 1, config/locales/admin 1, config 2, db 1 and 2 more)",
      ...[...unread].sort().map((file) => `      - ${file}`),
      "app methods skipped by name: 2 (to_h 1, == 1)",
      "      - A#to_h (app/models/a.rb:2)",
      "      - A#== (app/models/a.rb:3)",
    ]);
    await main(app, ["--json"]);
    const report = JSON.parse(lines.at(-1)!) as Report;
    expect(report.unread).toEqual([...unread].sort());
    expect(report.skippedMethods![0]).toMatchObject({ name: "A#to_h", line: 2 });
    expect(report.surfaces.api).toMatchObject({ total: 1 });
    await rm(`${dir}/rails`, { recursive: true });
    await main(await appOf({ "rails/app/models/a.rb": "class A\n  def a = 1\nend" }), []);
    expect(lines.at(-1)).toMatch(/^app overall/);
  });

  it("reads the rake tasks of the app and its engines", async () => {
    const app = await appOf(
      {
        "rails/lib/tasks/book_club.rake": `namespace :books do
  desc "Imports"
  task :import_all, [:file] => :environment do |t| task(:inner) end
  task "list": :environment
  task("books:list") { } if false
  multitask :gone
  task NAME => :environment do; end
  namespace(NAME) { task :a }
  def shelve(book) = task(:late)
  Rake::Task.define_task(:direct); Other.task(:not)
  module Extended; extend Rake::DSL; task :within; end
end
task :top`,
        "rails/engines/pay/lib/tasks/pay.rake": "task :pay",
        "rails/engines/lend/lib/tasks/lend.rake": "task :lend",
        "port/lib/tasks/book-club.rake.ts": `DSL.namespace("books", () => {
  DSL.task({ importAll: "environment" }, block(() => {}));
  DSL.task("list", [], () => {});
});
task(":top");
export function shelve(book: unknown) { return book; }`,
      },
      { other: { paths: ["engines/pay/lib/tasks/**"] } },
    );
    await main(app, ["--json"]);
    const { levels, unread } = JSON.parse(lines.at(-1)!) as Report;
    expect(levels.other!.items.map((i) => `${i.kind} ${i.name} ${i.status}`)).toEqual([
      "task pay missing",
      "task books:import_all matched",
      "task books:inner missing",
      "task books:list matched",
      "task books:books:list missing",
      "task books:gone missing",
      "task task NAME => :environment do; end unresolved",
      "task task :a unresolved",
      "task books:direct missing",
      "task books:within missing",
      "task top matched",
      "undefined #shelve matched",
      "class Extended missing",
    ]);
    expect(unread).toEqual(["engines/lend/lib/tasks/lend.rake"]);
    await rm(`${dir}/port`, { recursive: true });
    expect(await scaffold(app, [])).toBe(0);
    await main(app, ["--json"]);
    const written = (JSON.parse(lines.at(-1)!) as Report).levels.other!.items;
    const tasks = written.filter((i) => i.kind === "task");
    expect(tasks.filter((i) => i.status === "matched")).toHaveLength(9);
    expect(tasks.filter((i) => i.status === "unresolved")).toHaveLength(tasks.length - 9);
  });

  it("writes each rake task with its description, arguments and prerequisites", async () => {
    const app = await appOf({
      "rails/lib/tasks/books.rake": `namespace :book_club do
  desc "Imports the books"
  task :import_all, [:file_name, :dry] => [:environment, "db:schema_dump"] do |t| go end
  task(:purge, :before) { go }
  desc TEXT
  task list: :environment
  namespace(:x) { multitask({ both: %w[a b], order_only: :c }) { go } }
  task all: [:list, *REST]
end
task NAME => :a
self.task :top
Other.task :not`,
    });
    await scaffold(app, []);
    const source = await readFile(`${dir}/port/lib/tasks/books.rake.ts`, "utf8");
    expect(source.slice(source.indexOf("\n\n") + 2)).toBe(`DSL.namespace("book-club", () => {
  DSL.desc("Imports the books");
  DSL.task("import-all", new Map<unknown, unknown>([[["fileName", "dry"], ["environment", "db:schema-dump"]]]), block(() => { throw new NotImplementedError("lib/tasks/books.rake:3"); }));
  DSL.task("purge", ["before"], block(() => { throw new NotImplementedError("lib/tasks/books.rake:4"); }));
  // TODO lib/tasks/books.rake:6: the description is no literal
  DSL.task({ list: "environment" });
  DSL.namespace("x", () => {
    DSL.multitask({ both: ["a", "b"], orderOnly: "c" }, block(() => { throw new NotImplementedError("lib/tasks/books.rake:7"); }));
  });
  // TODO lib/tasks/books.rake:8: an argument or prerequisite is no literal
  DSL.task({ all: "list" });
});
DSL.task("top");
`);
  });

  it("reads a routing call on a block parameter, and a rake call on self", async () => {
    const read = await extractRuby(
      await appOf({
        "rails/config/routes.rb": `Rails.application.routes.draw do
  with_options(to: "a#w") { |o| o.get "w1"; o.get "w2"; r.get "no" }
  LIST.each { |page| get page; page.get "p"; Other.get "a" }
  LIST.each { |a, (b, *c), d = 1, e: 2, **nil| b.get "b"; c.get "c"; d.get "d"; e.get "e"; f.get "no" }
  LIST.each(&->(m) { m.get "a" }); LIST.each { _1.get "a"; _2.get "b" }; LIST.each { it.get "a" }
  if ADMIN then def draw_all(r) = r.get("a") end
end`,
        "rails/lib/tasks/a.rake":
          "self.namespace(:a) { self.task :b; self.multitask :c; Other.task :d }",
      }),
    );
    const { routes } = read["config/routes.rb"];
    expect(routes!.map((r) => `${r.draws} ${r.inside}`).join()).toBe("2 2,2 2,4 4,1 1,2 2,1 1");
    expect(read["lib/tasks/a.rake"].tasks!.map((t) => t.name)).toEqual(["a:b", "a:c"]);
  });

  it("counts a listed built-in job macro once, and still compares its options", async () => {
    const files = {
      "rails/app/jobs/a_job.rb": "class AJob\n  queue_as :low\n  def perform = 1\nend",
      "port/app/jobs/a-job.ts":
        'export class AJob { static { this.queueAs("low"); } perform() {} }',
      "rails/app/jobs/b_job.rb": "class BJob\n  discard_on Gone, wait: 1\nend",
      "port/app/jobs/b-job.ts":
        "export class BJob { static { this.discardOn(Gone, { wait: 2 }); } }",
    };
    const statuses = async (jobs: LevelsConfig["jobs"]) =>
      (await itemsOf(await appOf(files, { jobs }))).map((i) => `${i.name} ${i.status}`).join();
    expect(await statuses({})).toBe(
      "AJob#perform matched,queue_as :low matched,discard_on Gone, wait: [1] missing",
    );
    expect(await statuses({ macros: { queue_as: [], discard_on: ["wait"] } })).toBe(
      "AJob#perform matched,AJob queue_as low matched,BJob discard_on Gone matched,BJob discard_on Gone wait mismatched",
    );
  });

  it("reads Sorbet's generic constructors and the fields of an inherited struct", async () => {
    const { app, levels } = await readinessOf({
      "rails/app/models/line.rb": `class Line < T::Struct
  const :size, Integer
end`,
      "rails/app/models/long_line.rb": `class LongLine < Line
  const :width, Integer
  def a = width.zork
  def b = T::Array[Integer].new.zork
  def c = T::Hash[
    String, T::Array[Integer]
  ].new.zork
  def d = [T::Set[Integer].new, *T::Array[Integer].new].zork
  def e(*) = puts(*T::Array[Integer].new.zork, &T::Set[Integer].new)
  def f = puts *T::Hash[String, Integer].new.zork
end
class Plain < Other
  const :width, Integer
end`,
    });
    const found = [...levels.models!.unresolved, ...levels.models!.undefined];
    expect(found.map((use) => `${use.name} ${use.sites}`).sort()).toEqual([
      "Array.new.zork app/models/long_line.rb:4,app/models/long_line.rb:9",
      "Array.zork app/models/long_line.rb:8",
      "Hash.new.zork app/models/long_line.rb:7,app/models/long_line.rb:10",
      "Plain.const app/models/long_line.rb:13",
      "width.zork app/models/long_line.rb:3",
    ]);
    expect(JSON.stringify(levels)).not.toContain("T::");
    const items = (await itemsOf(app)).map((i) => i.name).join(" ");
    expect(items).toBe(
      "ApplicationRecord Line LongLine#a LongLine#b LongLine#c LongLine#d LongLine#e LongLine#f Plain",
    );
  });

  it("gives test helpers to test files only", async () => {
    const engines = ["vendor/engines/pay/spec/c", "lib/engines/pay/test/d"];
    const rails = ["lib/spec/tool", "app/services/test/tool2", "test/a", "spec/models/b"]
      .concat(engines)
      .map((file) => [`rails/${file}.rb`, "travel_to 1"]);
    const paths = { other: { paths: ["vendor/**"] } };
    const { levels } = await readinessOf(Object.fromEntries(rails), paths);
    const uses = Object.values(levels).flatMap((l) => [...l.unresolved, ...l.undefined]);
    expect(uses.flatMap((use) => use.sites).sort()).toEqual([
      "app/services/test/tool2.rb:1",
      "lib/spec/tool.rb:1",
    ]);
    expect(Object.values(levels).reduce((n, l) => n + l.calls, 0)).toBe(4);
  });

  it("imports each constant trails exports", async () => {
    await cp(path.join(FIXTURES, "large/rails"), `${dir}/rails`, { recursive: true });
    const own =
      "class Own < T::InexactStruct; const :a, Integer; def initialize(a) = super(a:); end; class Under < Own; const :b, Integer; end; module Lines; end; class Report; include Lines; end";
    await scaffold(await appOf({ "rails/app/models/own.rb": own }), []);
    const models = await readFile(`${dir}/port/app/models/own.ts`, "utf8");
    expect(models).not.toContain("lograge");
    expect(models).toContain(
      "  // TODO app/models/own.rb:1: a superclass has its own initialize: pass its fields to super\n",
    );
    const source = await readFile(`${dir}/port/lib/harbour/ports.ts`, "utf8");
    expect(source.match(/TODO.*/g)).toEqual([
      "TODO lib/harbour/ports.rb:7: Loofah::Unknown is not exported by its port",
      "TODO lib/harbour/ports.rb:8: Acme::Thing has no known port",
    ]);
    const crate = await readFile(`${dir}/port/app/models/crate.ts`, "utf8");
    expect(crate).toMatch(/\{ AASM \} from "\S+\/aasm";/);
    expect(crate).toMatch(/type \{\} from "\S+\/activemodel";/);
    expect(crate).toMatch(/\{ Serialization \} from "\S+\/activemodel\/serialization";/);
    expect(crate).toMatch(/\{ Model \} from "\S+\/discard";/);
    const line = await readFile(`${dir}/port/app/models/duty-line.ts`, "utf8");
    expect(line).toContain("super({ position, label, crates, tariff, cleared });");
  });

  it("names a constant by its Ruby class path, and lists the root modules", async () => {
    const file = path.join(ROOT, "packages/app-parity/lib/ported-constants.json");
    const table = JSON.parse(await readFile(file, "utf8")) as Record<string, object>;
    const constants: Record<string, string> = Object.assign({}, ...Object.values(table));
    expect(constants).toMatchObject({
      "TPM::KeyAttestation::Error": "#TPM.KeyAttestation.Error",
      "Nokogiri::CSS::Tokenizer": expect.any(String),
      "Sanitize::Config::BASIC": "/config/basic#BASIC",
      WebAuthn: "#WebAuthn",
      COSE: "#COSE",
      TPM: "#TPM",
      AndroidKeyAttestation: "#AndroidKeyAttestation",
      ViteRuby: "#ViteAssets",
    });
    const locals = /^(KeyAttestation|CSS|XML|Config|TypeCaster|Integrations|QueueAdapters|Event)::/;
    expect(Object.keys(constants).filter((name) => locals.test(name))).toEqual([]);
  });

  it.runIf(isBuilt)(
    "names only constants their package exports",
    async () => {
      const file = path.join(ROOT, "packages/app-parity/lib/ported-constants.json");
      const script = `import { constSet, TopLevel } from "@blazetrails/ruby-compat";
import { ActionController } from "@blazetrails/actionpack";
import { Base } from "@blazetrails/activerecord";
import table from "${file}" with { type: "json" };
constSet(TopLevel, "ApplicationController", ActionController.Base);
constSet(TopLevel, "ApplicationRecord", Base);
const wrong = [];
for (const [name, constants] of Object.entries(table)) {
  for (const [constant, port] of Object.entries(constants)) {
    const [subpath, path] = port.split("#");
    const module = await import(name + subpath);
    if (path.split(".").reduce((space, key) => space?.[key], module) == null) wrong.push(constant);
  }
}
process.stdout.write(JSON.stringify(wrong), () => process.exit(0));`;
      await mkdir(path.join(dir, "node_modules"));
      await symlink(path.join(ROOT, "packages"), path.join(dir, "node_modules/@blazetrails"));
      await writeFile(path.join(dir, "check.mjs"), script);
      const { stdout } = spawnSync("node", ["check.mjs"], { cwd: dir, encoding: "utf8" });
      expect(stdout).toMatch(/\[\]$/);
    },
    60_000,
  );

  it("starts with the gap between the app's Rails version and the ported one", async () => {
    const heading = async (version: string, body: string, ...more: string[]) => {
      await rm(`${dir}/rails`, { recursive: true, force: true });
      const files = more.map((file) => [`rails/${file}`, "Rails.application.config.x = 1\n"]);
      const app = await appOf({
        ...Object.fromEntries(files),
        "rails/Gemfile.lock": version && `GEM\n  specs:\n    ${version}\n`,
        "rails/config/application.rb": `class Application < Rails::Application\n${body}\nend`,
      });
      lines.length = 0;
      await main(app, []);
      return lines.slice(0, lines.indexOf("app surfaces:")).join("\n");
    };
    const ports = "and trails ports 8.1.";
    const upgrade = `${ports} Upgrade the Rails app first.`;
    const [old, current] = ["config.load_defaults 7.0", "config.load_defaults 8.1"];
    const computed = "config.load_defaults VERSION";
    const unknown = "load_defaults could not be read";
    const newer = "This release of trails does not port that Rails version yet.";
    for (const [version, body, expected] of [
      ["rails (7.1.3)", old, `this app is on 7.1.3 with load_defaults 7.0, ${upgrade}`],
      ["railties (7.1.3)", current, `this app is on 7.1.3, ${upgrade}`],
      ["rails (8.1.0)", 'config.load_defaults "7.0"', `this app has load_defaults 7.0, ${upgrade}`],
      ["rails (8.1.0)", "", `this app has no load_defaults, ${upgrade}`],
      ["rails (8.1.0)", computed, `${unknown}, ${ports}`],
      ["rails (7.1.3)", computed, `this app is on 7.1.3, ${unknown}, ${upgrade}`],
      ["rails (8.2.0.alpha)", old, `this app is on 8.2.0.alpha, ${ports} ${newer}`],
    ]) {
      expect(await heading(version, body)).toBe(`Rails: ${expected}`);
    }
    expect(await heading("rails (8.1.0)", current)).toBe("");
    const defaults = "config/initializers/new_framework_defaults_8_1.rb";
    const unfinished = `  unfinished Rails upgrade: ${defaults}`;
    expect(await heading("rails (8.1.0)", current, defaults)).toBe(unfinished);
    expect(lines).toContain("app config: 0/0 (n/a), 0/0 files ported, 0 excluded");
    await rm(`${dir}/rails/${defaults}`);
    const unversioned = "config/initializers/new_framework_defaults.rb";
    expect(await heading("rails (8.1.0)", current, unversioned)).toBe(
      `  unfinished Rails upgrade: ${unversioned}`,
    );
    expect(lines).toContain("app config: 0/0 (n/a), 0/0 files ported, 0 excluded");
    await main(await appOf({}, { config: { paths: ["config/environments/**"] } }), ["--json"]);
    expect((JSON.parse(lines.at(-1)!) as Report).rails).toEqual({
      ...{ app: "8.1.0", ported: expect.stringMatching(/^8\.1/), loadDefaults: "8.1" },
    });
  });

  it("notes only what no environment decides in config/database.yml", async () => {
    const guarded = `<% if ENV["CI"] %>\n    schema_dump: false\n<% end %>\n`;
    const environment = (name: string, body: string) => `${name}:\n  hub:\n    adapter: x\n${body}`;
    const problems = async (other: string) => {
      const yml = environment("production", guarded) + environment("development", other);
      const app = await appOf({ "rails/config/database.yml": yml });
      return (await extractRuby(app))["config/database.yml"].databases!.problems;
    };
    expect(await problems("    schema_dump: hub.rb\n")).toEqual([]);
    expect(await problems("")).toEqual(["ERB decides schema_dump of hub (config/database.yml:5)"]);
  });

  it("records a table name for the class it is set on", async () => {
    const app = await appOf({
      "rails/app/models/a.rb": `class A < B
  class << self
    def inherited(k)
      k.table_name = "a"
      k.abstract_class = true
    end
  end
end
class C < B
  def self.inherited(k)
    k.class_eval { self.table_name = "c"; self.abstract_class = true }
  end
end
class D < B; D.table_name = "d"; end
class E::F < B; ::E::F.table_name = "f"; end
class G < B; Other.table_name = "g"; end
module H
  def self.included(base)
    base.table_name = "h"
  end
end
module I
  def self.included(base)
    base.class_eval { self.table_name = "i" }
  end
end`,
    });
    const { owners = {} } = (await extractRuby(app))["app/models/a.rb"];
    const found = Object.entries(owners).map(([name, o]) => `${name} ${o.table} ${o.abstract}`);
    expect(found).toEqual([
      "A undefined false",
      "C undefined false",
      "D d false",
      "E::F f false",
      "G undefined false",
      "H h false",
      "I i false",
    ]);
  });

  it("lists the links that tie a large step together", async () => {
    const files: Record<string, string> = {
      "rails.json": JSON.stringify({ version: "v1", entities: {} }),
      "rails/app/models/application_record.rb":
        "class ApplicationRecord < ActiveRecord::Base\n  primary_abstract_class\nend",
    };
    for (let i = 0; i < 12; i++) {
      const body = `\n  belongs_to :next, class_name: "M${(i + 1) % 12}"`;
      files[`rails/app/models/m${i}.rb`] = `class M${i} < ApplicationRecord${body}\nend`;
    }
    const app = { ...(await appOf(files)), manifest: `${dir}/rails.json` };
    const steps = async (): Promise<string[]> => {
      lines.length = 0;
      await plan(app, []);
      return lines.filter((l) => !/ (write|unported|has its files)/.test(l));
    };
    const first = await steps();
    const at = first.indexOf("        leave out first, to port it in the order below:");
    expect(first[at + 1]).toMatch(/^ {10}M\d+ belongs_to :next \(app\/models\/m\d+\.rb:2\)$/);
    expect(first).toHaveLength(at + 2);
    expect(await steps()).toEqual(first);
    expect(first.at(-3)).toMatch(
      /^ {3}2\.( app\/models\/m\d+\.rb,?){5} and 7 more: port together$/,
    );

    const link = '\n  belongs_to :next, class_name: "M4"\nend';
    for (let i = 0; i < 12; i++) {
      const again = `; belongs_to :again, class_name: "M${(i + 1) % 12}"\nend`;
      files[`rails/app/models/m${i}.rb`] =
        i === 3
          ? "class M3 < ApplicationRecord; end"
          : files[`rails/app/models/m${i}.rb`].replace("\nend", again);
    }
    await appOf({ ...files, "rails/config/initializers/m3.rb": `class M3${link}` });
    expect(await steps()).toContain("          M3 belongs_to :next (config/initializers/m3.rb:2)");
  });

  it("reads a def in instance_eval as a singleton method", async () => {
    const app = await appOf({
      "rails/app/models/concerns/a.rb": `module A
  def self.included(base)
    base.instance_eval { def one = 1; belongs_to :author }
    base.instance_exec(1) { |n| def two = 1 }
    base.class_eval { def three = 1 }
  end
end`,
    });
    const { methods, models } = (await extractRuby(app))["app/models/concerns/a.rb"];
    const own = methods.filter((m) => m.singleton).map((m) => m.name);
    expect(own).toEqual(["included", "one", "two"]);
    expect(methods.at(-1)).toMatchObject({ name: "three", singleton: false });
    expect(models!.A.map((row) => `${row.macro} ${row.name}`)).toEqual(["belongs_to author"]);
  });

  it("compares the macros of jobs and other, and names one no class calls", async () => {
    const macros = { sidekiq_options: ["retry"], gone: [] };
    const files = {
      "rails/app/jobs/a_job.rb":
        "class AJob\n  sidekiq_options queue: :low, retry: 3\n  def perform = sidekiq_options(1)\nend",
      "port/app/jobs/a-job.ts":
        'export class AJob { static { this.sidekiqOptions({ queue: "low", retry: 3 }); } perform() {} }',
      "rails/app/serializers/b_serializer.rb": "class BSerializer\n  attributes :id, :title\nend",
      "port/app/serializers/b-serializer.ts":
        'export class BSerializer { static { this.attributes("id"); this.attributes("isbn"); } }',
      "rails/app/helpers/c_helper.rb": "module CHelper; end",
      "port/app/helpers/c-helper.ts": 'export class CHelper { static { this.attributes("id"); } }',
    };
    const app = await appOf(files, { jobs: { macros }, other: { macros: { attributes: [] } } });
    await main(app, ["--missing"]);
    expect(lines).toContain("app jobs: 2/2 (100.0%), 1/1 files ported, 0 excluded");
    expect(lines.filter((l) => /^ {6}|macro/.test(l))).toEqual([
      "  macro gone is called in no class body of this level",
      "      - BSerializer attributes title (app/serializers/b_serializer.rb:2)",
      "      + BSerializer attributes isbn",
    ]);
    const plain = await itemsOf({ ...app, levels: resolveLevels() });
    expect(plain.map((i) => i.name)).toEqual(["CHelper", "AJob#perform", "BSerializer"]);
  });

  const where = ["r.rb:1", "ported"];
  const none = { includes: [], extends: [], included: {} };
  const of = (own: object) => ({ ...none, class: own, instance: own });
  const entities = {
    "ActiveRecord::Base": of({ where, load: ["r.rb:2", "unported"] }),
    "ActionController::Base": of({ params: where }),
    "ActionView::Base": {
      ...of({ link_to: where }),
      includes: ["ActionDispatch::Routing::UrlFor"],
    },
    "ActionDispatch::Routing::UrlFor": none,
    "ActiveSupport::TestCase": of({ travel_to: where }),
  };
  const manifest = JSON.stringify({ version: "v1", entities });
  const readinessOf = async (files: Record<string, string>, config?: LevelsConfig) => {
    const record = "class ApplicationRecord < ActiveRecord::Base; end";
    const own = { "rails.json": manifest, "rails/app/models/application_record.rb": record };
    const app = { ...(await appOf({ ...own, ...files }, config)), manifest: `${dir}/rails.json` };
    lines.length = 0;
    await main(app, ["--readiness", "--json"]);
    return { app, levels: (JSON.parse(lines[0]) as Report).readiness!.levels };
  };
  const namesOf = (level: LevelUses) =>
    [...level.unresolved, ...level.undefined].map((u) => u.name);

  it("reads the calls of rake tasks", async () => {
    const rake =
      "namespace(:a) { desc 'x'; task(b: :environment) { Book.nme; verbose(false) { mkdir_p 'a' }; identical?; gone; own(1); far }; def own(x) = x }";
    const { levels } = await readinessOf({
      "rails/app/models/book.rb": "class Book < ApplicationRecord; end",
      "rails/lib/tasks/a.rake": rake,
      "rails/lib/tasks/b.rake": "namespace(:b) { def far = 1 }",
      "rails/lib/plain.rb": "def near = 1\nnear\nfar",
    });
    expect(levels.other!.undefined.map((u) => u.name)).toEqual([
      "lib/plain.rb.far",
      "Book.nme",
      "lib/tasks/a.rake.gone",
    ]);
    expect(levels.other!.unresolved).toEqual([]);
  });

  it("takes the columns of a structure.sql", async () => {
    const files = {
      "rails/db/structure.sql": `CREATE TABLE public.books (id bigint NOT NULL, title text);
CREATE TABLE public.parts PARTITION OF public.books FOR VALUES IN (1);
CREATE TABLE public.novels (genre text) INHERITS (public.books);
CREATE TABLE public.odes (b text) INHERITS (other.gone);`,
      "rails/app/models/novel.rb":
        "class Novel < ApplicationRecord; def a = [title, genre, odd]; end",
      "rails/config/database.yml": "production:\n  adapter: postgresql",
      "rails/app/models/book.rb":
        "class Book < ApplicationRecord; def a = [title, title?, self.title = 1, title_changed?, nme]; end",
    };
    const alone = await readinessOf(files);
    expect(namesOf(alone.levels.models!).sort()).toEqual(["Book.nme", "Novel.odd"]);
    lines.length = 0;
    await main(alone.app, ["--readiness"]);
    expect(lines.join("\n")).toContain(
      "  unknown columns: table public.parts is not read (db/structure.sql:2)\n  unknown columns: table public.odes is not read (db/structure.sql:4)",
    );
    const { levels } = await readinessOf({
      ...files,
      "rails/db/logs_structure.sql": "CREATE TABLE `lines` (`body` text);",
      "rails/config/database.yml":
        "production:\n  primary:\n    adapter: postgresql\n  logs:\n    adapter: mysql2\n    schema_dump: logs_structure.sql",
      "rails/db/schema.rb":
        'ActiveRecord::Schema[8.1].define(version: 1) { create_table("books") { |t| t.string "nme" } }',
      "rails/app/models/line.rb": "class Line < ApplicationRecord; def a = [body, gone]; end",
    });
    expect(namesOf(levels.models!).sort()).toEqual([
      "Book.title",
      "Book.title=",
      "Book.title?",
      "Book.title_changed?",
      "Line.gone",
      "Novel.genre",
      "Novel.odd",
      "Novel.title",
    ]);
  });

  it("reads through Sorbet's annotations", async () => {
    const book = `class Book < ApplicationRecord
  extend T::Sig
  include T::Helpers
  abstract!
  Elem = type_member
  sig { params(name: String).returns(T::Boolean) }
  def rename(name) = T.must(owner).update(name: T.let(name, String))
  sig do
    void
  end
  def a = Book.where(a: 1).nme
  def b = T.unsafe(Book)::Bar.go(T.must(Book)[0], b: T.must(
    T.let(<<~X, String)
      a, b
    X
  ), c: 1)
  def c = go *T.must(LIST), T.absurd(z), &T.must(z)
end`;
    const point = `class Point < T::Struct
  const(
    :x,
    Integer,
  )
  prop :y, T.nilable(Integer), factory: -> { T.must(Book).fresh }
  def sum = x.plus(y)
end
class Color < T::Enum; enums do Red = new("r") end; end`;
    const files = {
      "rails/app/models/book.rb": book,
      "rails/app/models/point.rb": point,
      "rails/app/controllers/books_controller.rb":
        "class BooksController < ActionController::Base\n  extend T::Sig\n  sig { void }\n  def show = params\nend",
    };
    const { app, levels } = await readinessOf(files);
    const found = [...levels.models!.unresolved, ...levels.models!.undefined];
    expect(found.map((use) => `${use.name} ${use.sites}`).sort()).toEqual([
      "Book.[] app/models/book.rb:12",
      "Book.fresh app/models/point.rb:6",
      "Book.go app/models/book.rb:17",
      "Book.owner app/models/book.rb:7",
      "Book.where.nme app/models/book.rb:11",
      "Book.z app/models/book.rb:17",
      "Book::Bar.go app/models/book.rb:12",
      "owner.update app/models/book.rb:7",
      "x.plus app/models/point.rb:7",
    ]);
    expect(levels.controllers).toMatchObject({ calls: 1, undefined: [] });
    expect((await itemsOf(app)).map((i) => i.name).join(" ")).toBe(
      "BooksController#show ApplicationRecord Book#rename Book#a Book#b Book#c Point#sum Color",
    );

    await cp(path.join(FIXTURES, "large/rails"), `${dir}/rails`, { recursive: true });
    await main((await readinessOf({})).app, ["--readiness", "--missing", "--all"]);
    expect(lines.join("\n")).not.toMatch(/\bT(::|\.)|\bsig\b|\benums\b/);

    const own = "module T; def self.must(x) = x; end\nclass Shelf; sig; def a = T.must(1); end";
    const packs = { models: { paths: ["**/app/models/**"] } };
    const kept = await readinessOf({ "rails/packs/pay/app/models/shelf.rb": own }, packs);
    expect(namesOf(kept.levels.models!)).toContain("Shelf.sig");
  });

  it("counts calls to the gems trails covers apart from those with no port", async () => {
    const { levels } = await readinessOf({
      "rails/Gemfile.lock":
        "GEM\n  specs:\n    acme-core (1.0)\n    acme-kit (1.0)\n      acme-core\n    activesupport (8.1)\n      concurrent-ruby\n    concurrent-ruby (1.3)\n    turbo-rails (2.0)\n    widget (1.0)\n\nDEPENDENCIES\n  activesupport\n  acme-kit\n  widget\n",
      "rails/app/models/widget.rb": "module Widget; end",
      "rails/app/models/c.rb":
        "class C\n  def a = I18n.t(:a)\n  def b = I18n.with_locale(:a)\n  def c = AcmeKit::Client.go\n  def d = Pay.x; def f = Web::Thing.x; def g = Turbo::X.y; def h = Concurrent::Map.new_one\n  def e = Widget.x\nend",
    });
    const { coveredGems, unportedGems } = levels.models!;
    const listed = [coveredGems, unportedGems].map((uses) => uses.map((u) => `${u.name} ${u.at}`));
    expect(listed).toEqual([
      ["I18n.t i18n", "I18n.with_locale i18n", "Turbo::X.y turbo-rails"],
      ["AcmeKit::Client.go acme-kit", "Concurrent::Map.new_one concurrent-ruby"],
    ]);
    expect(namesOf(levels.models!)).toEqual(["Pay.x", "Web::Thing.x", "Widget.x"]);
  });

  it("reads the files a level's paths claim, an engine's as the app's", async () => {
    const files = {
      "rails/packs/pay/app/models/pay/bill.rb":
        "class Pay::Bill < ApplicationRecord\n  def a = Pay::Bill.where(a: 1).nme\nend",
      "rails/packs/pay/app/controllers/pay/bills_controller.rb":
        "module Pay; class BillsController < ActionController::Base; def a = params; end; end",
      "rails/packs/pay/app/views/pay/bills/show.html.erb": "<%= link_to bills_path, page_path %>",
      "rails/packs/pay/config/routes.rb": "resources :bills\ndraw :more",
      "rails/packs/pay/config/routes/more.rb": "resources :pages",
      "rails/spec/models/a_spec.rb": "travel_to 1",
    };
    const paths = (level: string) => ({
      paths: [`**/{app,config}/${level}/**`, `**/config/${level}.rb`],
    });
    const config = Object.fromEntries(
      ["models", "controllers", "views", "routes"].map((l) => [l, paths(l)]),
    );
    const { app, levels } = await readinessOf(files, config);
    const calls = Object.entries(levels).map(([level, uses]) => `${level} ${uses.calls}`);
    expect(calls).toEqual(["models 1", "controllers 1", "routes 0", "views 1", "tests 1"]);
    expect(namesOf(levels.models!)).toEqual(["Pay::Bill.where.nme"]);
    expect(namesOf(levels.views!)).toEqual([]);
    const cache = await openCache(app);
    await readCalls(app, cache, await extractRuby(app, cache));
    expect(cache.parsed).toEqual([]);
  });

  describe("with the gems of the app", () => {
    const gemOf = (more: object) => ({
      ...{ includes: [], extends: [], instance: [], class: [], included: [], scopes: [], ...more },
    });
    const gemEntities = {
      devise: {
        DeviseController: gemOf({ superclass: "ApplicationController", instance: ["resource"] }),
        "Devise::SessionsController": gemOf({ superclass: "DeviseController" }),
      },
      pundit: { "Pundit::Authorization": gemOf({ instance: ["authorize", "policy_scope"] }) },
      discard: {
        "Discard::Model": gemOf({
          ...{ instance: ["discarded?"], included: ["kept"], scopes: ["kept"] },
        }),
      },
      aasm: {
        AASM: gemOf({ instance: ["aasm"], included: ["aasm"] }),
        "AASM::Base": gemOf({ instance: ["state", "event", "after_all_transitions"] }),
        "AASM::Core::Event": gemOf({ instance: ["transitions"] }),
      },
      absent: { "ActiveRecord::Base": gemOf({ instance: ["nme"] }) },
    };
    const lockOf = (...gems: string[]) =>
      `GEM\n  specs:\n${gems.map((gem) => `    ${gem} (1.0)\n`).join("")}\nDEPENDENCIES\n${gems.map((gem) => `  ${gem}\n`).join("")}`;
    const withGems = {
      ...(JSON.parse(manifest) as object),
      entities: {
        ...entities,
        "ActionController::Base": of({ params: where, before_action: where, redirect_to: where }),
        "ActionDispatch::IntegrationTest": of({ get: where }),
      },
      gemEntities,
    };
    const usesOf = async (files: Record<string, string>) => {
      const { app, levels } = await readinessOf({
        "rails.json": JSON.stringify(withGems),
        "rails/app/controllers/application_controller.rb":
          "class ApplicationController < ActionController::Base; include Pundit::Authorization; end",
        ...files,
      });
      const covered = (level: LevelUses) =>
        Object.fromEntries(level.coveredGems.map((u) => [u.name, u.at]));
      return { app, levels, covered };
    };

    it("follows the classes and modules of ported gems", async () => {
      const book = `class Book < ApplicationRecord
  include AASM
  include Discard::Model
  aasm do
    after_all_transitions :a
    %w[a b].each { |s| state s }
    event(:shut) { before { zap }; transitions from: :a, to: :b }
  end
  def a = [discarded?, self.class.kept.where(a: 1), nme]
  def event = 1
  def b = event
  transitions
end`;
      const { app, levels, covered } = await usesOf({
        "rails/Gemfile.lock": lockOf("aasm", "devise", "discard", "pundit", "zoo"),
        [`rails/vendor/bundle/ruby/3.3.0/gems/zoo-1.0/lib/zoo.rb`]:
          "module Zoo; def authorize = 1; def aasm = 1; def transitions = 1; def state = 1; end",
        "rails/app/models/book.rb": book,
        "rails/app/controllers/sessions_controller.rb": `class SessionsController < Devise::SessionsController
  before_action :a
  def create = [params, redirect_to("/"), resource, authorize(1), policy_scope(Book)]
end`,
      });
      expect(levels.controllers!.calls).toBe(3);
      expect(namesOf(levels.controllers!)).toEqual([]);
      expect(covered(levels.controllers!)).toEqual({
        ...{ resource: "devise", authorize: "pundit", policy_scope: "pundit" },
      });
      expect(namesOf(levels.models!).sort()).toEqual(["Book.nme", "Book.transitions", "Book.zap"]);
      expect(covered(levels.models!)).toEqual({
        ...{ aasm: "aasm", after_all_transitions: "aasm", before: "aasm", event: "aasm" },
        ...{ state: "aasm", transitions: "aasm", "discarded?": "discard", "class.kept": "discard" },
      });
      const { steps } = await readGemOrder(app);
      expect(steps.flat().map(({ gem, count }) => [gem, count])).toEqual([["zoo", 1]]);
    });

    it("knows what the gems of the app add to Rails' own classes", async () => {
      const controllers = gemOf({ includes: ["Devise::Controllers::Helpers"] });
      const devise = {
        "ActionController::Base": controllers,
        "ActionView::Base": gemOf({ instance: ["signed_in?"] }),
        "ActiveRecord::Base": gemOf({ extends: ["Devise::Models"] }),
        "Devise::Controllers::Helpers": gemOf({ includes: ["Devise::Controllers::SignInOut"] }),
        "Devise::Controllers::SignInOut": gemOf({ instance: ["sign_in"] }),
        "Devise::Models": gemOf({ instance: ["devise"] }),
      };
      const turbo = {
        "ActiveRecord::Base": gemOf({ includes: ["Turbo::Broadcastable"] }),
        "Turbo::Broadcastable": gemOf({}),
        "Turbo::Broadcastable::ClassMethods": gemOf({ instance: ["broadcasts_to"] }),
      };
      const names = "sign_in current_user authenticate_user! user_signed_in? devise broadcasts_to";
      const files = {
        "rails.json": JSON.stringify({
          ...withGems,
          entities: { ...withGems.entities, "ActionView::Base": of({}) },
          gemEntities: { devise, "turbo-rails": turbo },
        }),
        "rails/vendor/bundle/ruby/3.3.0/gems/zoo-1.0/lib/zoo.rb": `module Zoo; ${names
          .split(" ")
          .map((name) => `def ${name} = 1;`)
          .join(" ")} end`,
        "rails/config/routes.rb": `Rails.application.routes.draw do
  devise_for :users, :admins, controllers: {}
  scope(as: :shop) { devise_for :clerk }
  scope(as: "") { devise_for :clerks }
  devise_for :people, singular: :person
end`,
        "rails/app/models/user.rb":
          "class User < ApplicationRecord; devise :x; broadcasts_to :y; end",
        "rails/app/controllers/users_controller.rb": `class UsersController < ApplicationController
  before_action { authenticate_user! }
  def show = [sign_in(1), current_user, user_signed_in?, current_shop_clerk, current_clerk, person_session, admin_signed_in?, current_nobody]
end`,
        "rails/app/views/users/show.html.erb": "<%= current_user %><%= signed_in? %>",
      };
      const locked = { "rails/Gemfile.lock": lockOf("devise", "turbo-rails", "zoo") };
      const { app, levels, covered } = await usesOf({ ...files, ...locked });
      expect(covered(levels.models!)).toEqual({ devise: "devise", broadcasts_to: "turbo-rails" });
      expect(namesOf(levels.models!)).toEqual([]);
      const helpers = ["sign_in", "authenticate_user!", "current_user", "user_signed_in?"];
      const others = ["current_shop_clerk", "current_clerk", "person_session", "admin_signed_in?"];
      expect(Object.keys(covered(levels.controllers!)).sort()).toEqual(
        [...helpers, ...others].sort(),
      );
      expect(new Set(Object.values(covered(levels.controllers!)))).toEqual(new Set(["devise"]));
      expect(namesOf(levels.controllers!)).toEqual(["UsersController.current_nobody"]);
      expect(Object.keys(covered(levels.views!)).sort()).toEqual(["current_user", "signed_in?"]);
      const { steps } = await readGemOrder(app);
      expect(steps.flat().map(({ gem, count }) => [gem, count])).toEqual([]);

      const unlocked = await usesOf({ "rails/Gemfile.lock": lockOf("zoo") });
      expect(unlocked.covered(unlocked.levels.models!)).toEqual({});
      expect(unlocked.covered(unlocked.levels.controllers!)).toEqual({});
    });

    it("knows the methods of RSpec and the names a spec defines", async () => {
      const spec = `require "rails_helper"
RSpec.describe Book, type: :model do
  let(:book) { create(:book) }
  let!(:get) { 1 }
  subject(:thing) { build_stubbed(:book) }
  before { allow(book).to receive(:x).with(1).and_return(2) }
  it { is_expected.to eq(1) }
  it "works" do
    expect(thing).not_to be_open
    expect { helper_one }.to change(Book, :count).by(1).and have_enqueued_job
    get
    nothing_here
  end
  def helper_one = 1
end`;
      const files = {
        "rails/app/models/book.rb": "class Book < ApplicationRecord; end",
        "rails/spec/models/book_spec.rb": spec,
        "rails/spec/requests/books_spec.rb": 'RSpec.describe("a") { it { get "/" } }',
        "rails/spec/models/page_spec.rb": 'RSpec.describe("a") { it { get "/" } }',
        "rails/spec/acceptance/books_spec.rb":
          'RSpec.describe("a", type: :request) { it { get "/" } }',
        "rails/spec/acceptance/focused_spec.rb":
          'RSpec.fdescribe("a", { type: :request }) { it { get "/" } }',
        "rails/spec/requests/nested_spec.rb":
          'RSpec.describe("a") { it { get "/" }; describe("j", type: :job) { it { eq(1) } } }',
        "rails/spec/requests/computed_spec.rb":
          'RSpec.describe("a", type: KIND) { it { get "/" } }',
        "rails/spec/requests/page_spec.rb": 'RSpec.describe("a", type: :model) { it { get "/" } }',
        "rails/lib/own.rb": "class Own; let(:bar) { 1 }; def a = bar; end",
      };
      const gems = ["rspec-core", "rspec-expectations", "rspec-mocks", "rspec-rails"];
      const { levels, covered } = await usesOf({
        ...files,
        "rails/Gemfile.lock": lockOf(...gems, "factory_bot"),
      });
      expect(levels.tests!.calls).toBe(5);
      expect(namesOf(levels.tests!)).toEqual([
        "spec/models/book_spec.rb.nothing_here",
        "spec/models/page_spec.rb.get",
        "spec/requests/page_spec.rb.get",
      ]);
      expect(namesOf(levels.other!).sort()).toEqual(["Own.bar", "Own.let"]);
      expect(covered(levels.tests!)).toMatchObject({
        ...{ let: "rspec-core", it: "rspec-core", expect: "rspec-expectations" },
        ...{ be_open: "rspec-expectations", "expect.not_to": "rspec-expectations" },
        ...{ "receive.with.and_return": "rspec-expectations", have_enqueued_job: "rspec-rails" },
      });
      const factories = [...levels.tests!.coveredGems, ...levels.tests!.unportedGems];
      const made = factories.filter((u) => u.at === "factory_bot").map((u) => u.name);
      expect(made.sort()).toEqual(["build_stubbed", "create"]);
      const without = await usesOf({ ...files, "rails/Gemfile.lock": lockOf("factory_bot") });
      expect(namesOf(without.levels.tests!)).toContain("spec/models/book_spec.rb.expect");
    });
  });

  it("shows the first of a long list, and all of it with --all", async () => {
    const calls = Array.from({ length: 60 }, (_, i) => `  def m${i} = Book.load(gone${i}.x)`);
    const book = `class Book < ApplicationRecord\n${calls.join("\n")}\nend`;
    const { app } = await readinessOf({ "rails/app/models/book.rb": book });
    const show = async (...args: string[]) => {
      lines.length = 0;
      await main({ ...app, surfaces: ["tests"] }, ["--readiness", "--missing", ...args]);
      return lines
        .join("\n")
        .split("\n")
        .filter((l) => /^ {6}([ ?]|- Active)/.test(l));
    };
    const short = await show();
    expect(lines.join("\n")).not.toMatch(/.{500}/);
    expect(short.slice(0, 7)).toEqual([
      "      - ActiveRecord::Base.load (r.rb:2): 60",
      ...[2, 3, 4, 5, 6].map((line) => `          app/models/book.rb:${line}`),
      "          and 55 more",
    ]);
    expect(short).toContain("      ? and 10 more unresolved");
    expect((await show("--all")).filter((l) => l.includes("? unresolved"))).toHaveLength(60);
  });
});

it("finds the links that split a step two of them tie", () => {
  const files = Array.from({ length: 12 }, (_, i) => `m${i}`);
  const chain = files.slice(1).map((file, i) => ({ from: `m${i}`, file }));
  const back = (macro: string, name: string, through?: string) => {
    return { from: "m11", file: "m0", link: { macro, name, through, at: "m11:1" } };
  };
  const [concern, notes] = [back("include", "Paged"), back("has_many", "notes", "pages")];
  const namesOf = (edges: typeof chain) => looseLinks(files, edges).links.map((l) => l.name);
  expect(namesOf([...chain, concern])).toEqual(["Paged"]);
  expect(namesOf([...chain, notes, concern])).toEqual(["Paged", "notes"]);
  expect(namesOf(chain)).toEqual([]);
  expect(looseLinks(files.slice(0, 10), [...chain, concern]).links).toEqual([]);
});

it("covers Sorbet, development tools and the standard library", async () => {
  const gems =
    "sorbet sorbet-runtime tapioca rubocop-rails yard yard-sorbet pry-byebug rspec-rails timecop guard spring logger uri zlib net-http";
  const direct = new Set([...gems.split(" "), "state_machines-rspec", "rubocopy"]);
  const rows = classifyGems({ gems: new Map(), direct }, await loadGemRegistry());
  expect(rows.filter((r) => r.status !== "not-needed").map((r) => `${r.gem} ${r.status}`)).toEqual([
    "rubocopy no port",
    "state_machines-rspec ported",
  ]);
  const notNeeded = {
    "a-*": { reason: "wide" },
    "a-b*": { reason: "long" },
    "a-bc": { reason: "own" },
  };
  const given = new Set(["a-x", "a-bd", "a-bc"]);
  const own = classifyGems({ gems: new Map(), direct: given }, { ported: {}, notNeeded });
  expect(own.map((r) => r.reason)).toEqual(["own", "long", "wide"]);
});
