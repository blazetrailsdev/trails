import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compareApp, extractRuby, main, type ItemResult } from "../lib/app-compare.js";
import { classifyGems, loadGemRegistry } from "../lib/deps.js";
import { resolveLevels, type LevelsConfig } from "../lib/levels.js";
import type { App } from "../lib/load-config.js";
import { looseLinks, plan } from "../lib/plan.js";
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

const KNOWN_ERRORS: Record<string, string> = {
  "app/errors/berth-taken.ts TS2416": "scaffold-overrides-an-inherited-property",
  "app/errors/berth-taken.ts TS2425": "scaffold-overrides-an-inherited-property",
  "app/policies/vessel-policy.ts TS2300": "scaffold-writes-policy-scopes-as-static-members",
  "app/policies/vessel-policy.ts TS2339": "scaffold-writes-policy-scopes-as-static-members",
};

describe.runIf(hasRuby)("a large app", () => {
  it.runIf(isBuilt)(
    "scaffolds the fixture app to files that type-check",
    async () => {
      await cp(path.join(FIXTURES, "large/rails"), `${dir}/rails`, { recursive: true });
      const paths = ["app/models/**", "engines/*/app/models/**"];
      const app = await appOf({}, { models: { paths }, other: { paths: ["engines/*/lib/**"] } });
      expect(await scaffold(app, [])).toBe(0);
      await mkdir(`${dir}/port/node_modules`);
      await symlink(path.join(ROOT, "packages"), `${dir}/port/node_modules/@blazetrails`);
      const tsconfig = `{ "extends": "${ROOT}/examples/electron-writebook/tsconfig.json",
      "compilerOptions": { "rootDir": ".", "types": [], "plugins": [] }, "include": ["app", "engines", "lib"] }`;
      await appOf({ "port/package.json": '{ "type": "module" }', "port/tsconfig.json": tsconfig });
      const args = ["exec", "tsc", "--noEmit", "--pretty", "false", "-p", `${dir}/port`];
      const { stdout } = spawnSync("pnpm", args, { cwd: ROOT, encoding: "utf8" });
      const found = stdout.matchAll(/^\S*?((?:app|engines|lib)\/\S+)\(\d+,\d+\): error (TS\d+)/gm);
      const errors = new Set([...found].map(([, file, code]) => `${file} ${code}`));
      expect([...errors].sort()).toEqual(Object.keys(KNOWN_ERRORS).sort());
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
    const unread = [".tools/a.rb", "a.rb", "db/seeds.rb", "lib/tasks/a.rake", "config/puma.rb"];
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
      "app unread files: 8 (.tools 1, . 1, config/locales/admin 1, config 2, db 1, engines/pay/lib 1, lib/tasks 1)",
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
