import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../lib/app-compare.js";
import { resolveApp, type App } from "../lib/load-config.js";
import type { Report } from "../lib/report.js";
import { CORE_ERRORS, ERRNOS, STDLIB_CLASSES, STDLIB_ERRORS, scaffold } from "../lib/scaffold.js";

const ROOT = path.join(import.meta.dirname, "../../..");
const WRITEBOOK = path.join(ROOT, "vendor/writebook/v1.2.9");

const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const isBuilt = existsSync(path.join(ROOT, "packages/actionmailer/dist/index.d.ts"));
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;

const TSCONFIG = `{
  "extends": "${ROOT}/examples/electron-writebook/tsconfig.json",
  "compilerOptions": { "rootDir": ".", "types": [], "plugins": [] }, "include": ["app", "db", "lib"]
}`;

let dir: string, lines: string[];

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "app-parity-scaffold-"));
  lines = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true });
});

async function write(files: Record<string, string>): Promise<void> {
  for (const [file, source] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), source);
  }
}

async function appFor(root = "rails", config = {}): Promise<App> {
  await mkdir(path.join(dir, "port"), { recursive: true });
  const roots = { rails: { root: path.resolve(dir, root) }, port: { root: "port" } };
  return resolveApp({ ...roots, ...config }, path.join(dir, "parity.config.ts"));
}

const read = (file: string) => readFile(path.join(dir, "port", file), "utf8");

async function report(app: App): Promise<Report> {
  await main(app, ["--json"]);
  return JSON.parse(lines.at(-1)!) as Report;
}

function open(result: Report, surface: string): string[] {
  const items = Object.values(result.levels).flatMap((level) => level.items);
  return items.filter((i) => i.surface === surface && i.status !== "matched").map((i) => i.name);
}

async function link(): Promise<string> {
  await mkdir(path.join(dir, "port/node_modules"));
  await symlink(path.join(ROOT, "packages"), path.join(dir, "port/node_modules/@blazetrails"));
  await write({ "port/package.json": '{ "type": "module" }', "port/tsconfig.json": TSCONFIG });
  return path.join(dir, "port");
}

const RAILS = {
  "rails/Gemfile.lock": "GEM\n  specs:\n    activerecord (8.0.1)\n    pg (1.5.9)\n",
  "rails/db/schema.rb": `ActiveRecord::Schema[8.0].define(version: 2026_01_02_030405) do
  enable_extension "pg_catalog.plpgsql"
  create_table "orders", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.string "first_name", limit: 40, default: "", null: false
    t.jsonb "settings", default: {}
    t.datetime "sent_at", precision: nil
    t.bigint "serial", default: 9223372036854775807
    t.int8range "serials", default: 1..9223372036854775807
    t.int8range "parts", default: 9223372036854775807...::Float::INFINITY
    t.daterange "season", default: "2024-01-01"...nil
    t.binary "seal", default: "\\xFF"
    t.check_constraint "serial >= 0", name: "serial_check"
    t.references "customer", foreign_key: true
    t.index ["first_name", "serial"], name: "by_name", order: { serial: :desc }, where: "(serial > 0)"
    t.timestamps
  end
  add_foreign_key "orders", "customers", column: "buyer_id", on_delete: :cascade
end
`,
  "rails/app/models/application_record.rb":
    "class ApplicationRecord < ActiveRecord::Base; primary_abstract_class; end",
  "rails/app/models/customer.rb": "class Customer < ApplicationRecord; end",
  "rails/app/models/order/notifier.rb":
    "class Order::Notifier < Struct.new(:order); class Failed < StandardError; end; def call; end; end",
  "rails/app/models/order/totals.rb": `module Order::Totals
  extend ActiveSupport::Concern
  include Taxed
  included do
    validates_each(:total) { |r, a, v| r.errors.add(a) }
  end
  class_methods { def sum_of(orders, with: 1) = 1 }
  def total? = true
  def total=(value); end
  def total; end
end
`,
  "rails/app/models/concerns/taxed.rb": "module Taxed; def self.rate = 1; def tax(a); end; end",
  "rails/app/models/order.rb": `class Order < ApplicationRecord
  include Totals, AASM
  belongs_to :customer, optional: true, default: -> { Customer.first }
  has_many(:line_items, -> { order(:id) }, dependent: :delete_all, inverse_of: :order) { }
  has_many :gift_cards, through: :line_items, class_name: "Gift::Card", **OPTIONS
  has_one_attached(:invoice) { |a| a.variant :small }
  has_rich_text :notes
  serialize :settings, coder: JSON
  store_accessor :settings, :ui_theme, :font, prefix: :ui
  enum :state, %w[ open closed ].index_by(&:itself), prefix: true
  validates :first_name, :terms_of_service, presence: true, length: { minimum: 3, too_short: "no" }, on: :create
  validates_uniqueness_of :first_name, scope: :state
  validate :total_is_positive, unless: -> { total.nil? }
  before_save :set_total!, if: [ :total?, :open? ]
  after_commit(on: :create) { deliver }
  delegate :name, :email?, to: :customer, prefix: :buyer, allow_nil: true
  scope :sent, -> { where.not(sent_at: nil) }
  def initialize(attributes = {}); super; end
end
`,
  "rails/app/controllers/orders_controller.rb":
    "class OrdersController < ActionController::Base; before_action :set_order; def index; end; end",
  "rails/app/jobs/send_job.rb": "class SendJob < ActiveJob::Base; def perform(order) = order; end",
  "rails/app/mailers/order_mailer.rb": "class OrderMailer < ActionMailer::Base; def sent; end; end",
  "rails/app/channels/application_cable/channel.rb":
    "module ApplicationCable; class Channel < ActionCable::Channel::Base; end; end",
  "rails/lib/scrubber.rb": "class Scrubber < Loofah::Scrubber; def scrub(n) = n; end",
  "rails/test/models/order_test.rb": "class OrderTest; def test_sends_it; end; end",
  "rails/app/models/admin/application_record.rb":
    "class Admin::ApplicationRecord < ActiveRecord::Base; self.abstract_class = true; end",
  "rails/app/models/entry.rb":
    "class Entry < Struct.new(:a); include ActiveModel::Model; validates :a, presence: true; end",
  "rails/app/models/shelf.rb": `class Shelf < ApplicationRecord
  include Searchable, Sortable
  has_many(:slots, after_add: ->(slot) { slot }) { def free = 1 }
  with_options(comparison: { greater_than: :starts_on, message: :too_late }, except_on: :first_step) { validates :ends, numericality: { only_integer: :whole? } }
  enum :direction, { in: :in, message: :message }, validate: { message: :bad_way }
  validates :kind, inclusion: { in: %i[ a_b c ] }, uniqueness: { scope: :owner_id }, exclusion: { in: -> { [] } }
  module Searchable
    extend ActiveSupport::Concern
    class_methods { def search = 1 }
    def self.build = 1
    def self.package = 1
  end
  module Sortable
    extend ActiveSupport::Concern
    class_methods { def sort = 1 }
    def self.build = 1
    class Error < StandardError; end
  end
  class Error < StandardError; end
end
`,
  "rails/app/models/post.rb": String.raw`class Post < ApplicationRecord
  include Taggable, Rankable
  has_many :comments
  has_secure_token :auth_token, length: 36
  attribute :score, :integer, default: 0
  normalizes :title, :slug, with: ->(value) { value.strip }
  generates_token_for(:password_reset, expires_in: 900) { updated_at }
  alias_attribute :head_line, :title
  attr_readonly :slug, :kind
  encrypts :api_key, deterministic: true
  accepts_nested_attributes_for :comments, reject_if: :all_blank
  validates :slug, :title, format: { with: /\A[\h\-]+\z/i }, length: { in: (1..30) }
  validates_numericality_of :score, in: 0...10
end
`,
  "rails/app/models/concerns/taggable.rb": `module Taggable
  extend ActiveSupport::Concern
  validates :label, presence: true
  include Countable
  included { include Rankable }
  module ClassMethods
    def tagged_with(names, any: false, **rest, &block) = 1
  end
  class_methods { def top(*) = 1 }
  def label; end
end
`,
  "rails/app/models/concerns/countable.rb":
    "module Countable; extend ActiveSupport::Concern; class_methods { def tagged_with; end }; def label; end; def name; end; end",
  "rails/app/models/concerns/rankable.rb": "module Rankable; def label; end; end",
  "rails/app/models/tag.rb":
    "class Tag; include ActiveModel::Model; attr_accessor :a; validates :a, presence: true; end",
  "rails/app/models/concerns/named.rb":
    "module Named; extend ActiveSupport::Concern; include ActiveModel::Model; def persisted?; end; end",
  "rails/app/models/label.rb": "class Label; include Named; end",
  "rails/app/models/box.rb": `module Box
  class A::Error; include ActiveModel::Model; validates :a, presence: true; def code; end; end
  class B::Error; include ActiveModel::Model; validates :b, presence: true; def reason; end; end
end
`,
  "rails/app/controllers/concerns/authenticated.rb": `module Authenticated
  extend ActiveSupport::Concern
  included do
    before_action :require_user!, only: %i[ index show ]
    delegate :user, to: :session
  end
end
`,
  "rails/lib/audited.rb":
    "module Audited; extend ActiveSupport::Concern; included { has_many :audits, as: :audited }; end",
  "rails/lib/params.rb": `class Params
  def initialize(a, b = nil, c = [:x_y], d: 1..2, default: now, **) = 1
  def splat(a, *names, z, key:, &) = 1
  def pair((left, right), new_name, delete: false) = 1
  def forward(...) = 1
end
`,
  "rails/config/application.rb": "class Application < Rails::Application; end",
  "rails/lib/loose.rb": "def helper_method(a, b = 1) = a\n",
};

const DATABASES = {
  "rails/config/database.yml": `production:
  primary:
    adapter: postgresql
  stats:
    migrations_paths: db/stats_migrate
  hub:
    migrations_paths: db/hub
test:
  primary:
    adapter: postgresql
  stats:
    schema_dump: runs.rb
    migrations_paths: db/stats_migrate
`,
  "rails/db/stats_schema.rb": `ActiveRecord::Schema[8.0].define(version: 1) do
  create_table "runs", force: :cascade
end
`,
  "rails/db/runs.rb": "ActiveRecord::Schema[8.0].define(version: 2) do\nend\n",
  "rails/db/hub_schema.rb": "ActiveRecord::Schema[8.0].define(version: 1) do\nend\n",
  "rails/db/migrate/20240101000000_create_books.rb": `class CreateBooks < ActiveRecord::Migration[7.1]
  disable_ddl_transaction!

  def up
    create_table :books, id: :uuid, default: -> { "gen_random_uuid()" } do |t|
      t.string :title, :subtitle, null: false, limit: 40
      t.jsonb :settings, default: {}
      t.references :author, null: false, foreign_key: { to_table: :people, on_delete: :cascade }
      t.timestamps
    end
    change_table :books, bulk: true do |t|
      t.rename :title, :name
      t.remove :subtitle, type: :string
      t.change_default :settings, { "dark_mode" => true }
      t.remove_exclusion_constraint name: "overlap"
    end
    add_index :books, %i[ name author_id ], unique: true, order: { name: :desc }, algorithm: :concurrently
    execute <<~SQL
      UPDATE books
        SET name = ''
    SQL
  end

  def down
    remove_reference :books, :author, null: false, foreign_key: true, index: false
    remove_foreign_key :books, column: :author_id
    remove_column :books, :name, :string, null: false, default: ""
    change_column_default :books, :name, from: nil, to: "x"
    change_column_default :books, :settings, from: {}, to: { "dark_mode" => true }
    rename_enum_value :mood, from: "sad", to: "blue"
    drop_table :books, if_exists: true
  end
end
`,
  "rails/db/migrate/20240102000000_backfill_books.catalog.rb": `class BackfillBooks < ActiveRecord::Migration[8.2]
  def up
    add_column :books, :pages, :integer
    Book.find_each { |book| book.update!(pages: 1) }
  end

  def down; end
end
`,
  "rails/db/migrate/20240103000000_shelve_books.rb": `class ShelveBooks < ActiveRecord::Migration[8.0]
  def change
    create_table(:shelves, &columns)
    add_column :books, :shelf, :string
  end

  def add_column(*) = super
end
`,
  "rails/db/migrate/20240104000000_drop_shelves.rb": "",
  "rails/db/stats_migrate/001_create_runs.rb":
    "class CreateRuns < ActiveRecord::Migration[8.0]\n  def change = create_table(:runs)\nend\n",
  "rails/db/hub/002_create_hubs.rb":
    "class CreateHubs < ActiveRecord::Migration[8.0]\n  include Helpers\n  def change = drop_table(:hubs)\nend\n",
};

const BOOT = `import { Base, Reflection } from "@blazetrails/activerecord";
import { include, prepend } from "@blazetrails/activesupport";
import { rbObjSingletonClass } from "@blazetrails/ruby-compat";
import { Model } from "@blazetrails/activestorage/attached/model.js";
import { ActiveRecordExtensions, ReflectionExtension } from "@blazetrails/activestorage/reflection.js";
include(Base, Model);
include(Base, ActiveRecordExtensions);
prepend(rbObjSingletonClass(Reflection), ReflectionExtension);
`;

const RESOLVED = `await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
const { Post } = await import("./app/models/post.ts");
const { Label } = await import("./app/models/label.ts");
if (!Label.validates) throw new Error("ActiveModel::Model is not included");
const at = (call) => { try { call(); } catch (error) { return error.message; } };
const found = [Post.prototype.label, Post.taggedWith, Post.top, Label.prototype.isPersisted].map((method) => at(() => method.call(Post, [])));
const expected = ["taggable.rb:10", "taggable.rb:7", "taggable.rb:9", "named.rb:1"].map((line) => "app/models/concerns/" + line);
if (String(found) !== String(expected)) throw new Error(found.join());
`;

describe.runIf(hasRuby)("trails-parity scaffold", () => {
  it("writes what the report lists as missing", async () => {
    await write(RAILS);
    const app = await appFor();
    expect(await scaffold(app, [])).toBe(0);
    expect(lines.at(-1)).toBe("port: 28 file(s) scaffolded");
    const result = await report(app);
    expect(open(result, "api")).toEqual(["before_action :set_order"]);
    expect([...open(result, "models"), ...open(result, "schema")]).toEqual([]);
    const shelf = await read("app/models/shelf.ts");
    expect(shelf).toContain(
      '{ in: "in", message: "message" }, { validate: { message: ":bad_way" } }',
    );
    expect(shelf).toContain('{ greaterThan: ":startsOn", message: ":too_late" }');
    expect(shelf).toContain('exceptOn: "firstStep", numericality: { onlyInteger: ":isWhole" }');
    expect(await read("db/schema.ts")).toContain("default: 9223372036854775807n");
    expect(await read("app/models/order.ts")).toContain('{ open: "open", closed: "closed" }');
    expect(result.levels.tests!.items.map((i) => i.status)).toEqual(["skipped"]);
    expect(await read("app/models/order/totals.ts")).toContain(
      '  setTotal(value: unknown): never {\n    throw new NotImplementedError("app/models/order/totals.rb:9");\n  },',
    );
  });

  it("keeps the Ruby parameters, and joins the names of one call", async () => {
    await write(RAILS);
    await scaffold(await appFor(), []);
    const params = await read("lib/params.ts");
    expect(params.match(/^ {2}\w+\(.*(?= \{$)/gm)).toEqual([
      '  constructor(a: unknown, b: unknown = null, c: unknown = ["x_y"], { d = new Range(1, 2), default: default_ = ((): never => { throw new NotImplementedError("lib/params.rb:2"); })(), ...options }: { d?: unknown; default?: unknown; [key: string]: unknown } = {})',
      "  splat(a: unknown, ...names: unknown[] /* z: unknown, { key }: { key: unknown }, block?: (...args: unknown[]) => unknown */): never",
      "  pair([left, right]: unknown[], newName: unknown, { delete: delete_ = false }: { delete?: unknown } = {}): never",
      "  forward(...args: unknown[]): never",
    ]);
    const post = await read("app/models/post.ts");
    expect(post).toContain("include(this, Rankable);\n    include(this, Taggable);");
    for (const call of [
      'hasSecureToken("auth_token", { length: 36 })',
      'attribute("score", "integer", { default: 0 })',
      'aliasAttribute("head_line", "title")',
      'attrReadonly("slug", "kind")',
      'acceptsNestedAttributesFor("comments", { rejectIf: "allBlank" })',
      'validates("slug", "title", { format: { with: /^[0-9a-fA-F\\-]+$/iu }, length: { in: new Range(1, 30) } })',
      'validatesNumericalityOf("score", { in: new Range(0, 10, true) })',
    ]) {
      expect(post).toContain(`this.${call};`);
    }
    expect(await read("app/models/concerns/taggable.ts")).toContain(
      'extend(Taggable, Concern).included(null, function (this: typeof Base) {\n  this.validates("label", { presence: true });\n  include(this, Rankable);\n});\ninclude(Taggable, Countable);',
    );
    expect(await read("app/controllers/concerns/authenticated.ts")).toContain(
      'this: typeof ActionController.Base) {\n  this.beforeAction(":requireUserBang", { only: ["index", "show"] });',
    );
    expect(await read("lib/audited.ts")).toContain('this.hasMany("audits", { as: "audited" });');
    expect(await read("app/models/box.ts")).toMatch(/class Error \{[^]*class BoxBError \{/);
  });

  it.runIf(isBuilt)("imports the core errors that ruby-compat ports, and loads", async () => {
    const names = [...CORE_ERRORS, ...ERRNOS.map((name) => `Errno::${name}`)];
    const errors = names.map(
      (name) => `class My${name.replace("::", "")} < ${name}; def initialize(a) = super(a); end\n`,
    );
    await write({
      "rails/lib/errors.rb": errors.join(""),
      "rails/lib/encoding_error.rb":
        "class BadBytes < ::Encoding::InvalidByteSequenceError; end\nclass Odd < Racc::ParseError; end",
      "rails/lib/shop/key_error.rb": "module Shop; class KeyError < ::KeyError; end; end",
      "rails/lib/shop/missing.rb": "module Shop; class Missing < KeyError; end; end",
    });
    await scaffold(await appFor(), []);
    expect(await read("lib/errors.ts")).not.toContain("TODO");
    expect(await read("lib/encoding-error.ts")).toContain(
      'import { ParseError } from "@blazetrails/ruby-compat/racc/parser";',
    );
    expect(await read("lib/shop/missing.ts")).toContain(
      'import { KeyError } from "./key-error.ts";',
    );
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    const script = `import * as compat from "@blazetrails/ruby-compat";
const errors = await import("./lib/errors.ts");
const { Missing } = await import("./lib/shop/missing.ts");
const isA = (klass, parent) => Object.getPrototypeOf(klass) === parent;
const { Errno } = compat;
if (Object.keys(Errno).sort().join() !== ${JSON.stringify(ERRNOS.join())}) throw new Error("Errno");
const portOf = (name) => {
  const [space, own] = name.split("::");
  if (space === "Errno") return Errno[own];
  return compat[space === "Math" ? "MathDomainError" : (own ?? space)];
};
const wrong = ${JSON.stringify(names)}.filter((name) => !isA(errors["My" + name.replace("::", "")], portOf(name)));
if (wrong.length > 0) throw new Error(wrong.join());
if (!isA(Object.getPrototypeOf(Missing), compat.KeyError)) throw new Error("Missing");`;
    const node = spawnSync("node", ["--input-type=module", "-e", script], {
      cwd,
      encoding: "utf8",
    });
    expect(node).toMatchObject({ status: 0, stderr: "" });
  });

  it.runIf(isBuilt)("imports the standard library errors that ruby-compat ports", async () => {
    const names = Object.keys(STDLIB_ERRORS);
    const errors = names.map((name) => {
      const own = `My${name.replaceAll("::", "")}`;
      return `class ${own} < ${name}; end\nclass ${own}Now < ${name}; def initialize(a) = super(a); end\n`;
    });
    await write({
      "rails/lib/errors.rb": errors.join(""),
      "rails/lib/unreachable.rb":
        "class Unreachable < SocketError; end\nclass Expired < Timeout::ExitException; end",
      "rails/lib/shop/socket_error.rb": "module Shop; class SocketError < ::SocketError; end; end",
      "rails/lib/shop/closed.rb": "module Shop; class Closed < SocketError; end; end",
    });
    await scaffold(await appFor(), []);
    expect(await read("lib/errors.ts")).not.toContain("TODO");
    const unreachable = await read("lib/unreachable.ts");
    expect(unreachable).toContain('import { SocketError } from "@blazetrails/ruby-compat";');
    expect(unreachable.match(/TODO.*/g)).toEqual([
      "TODO lib/unreachable.rb:2: Timeout::ExitException is not exported by its port",
    ]);
    expect(await read("lib/shop/closed.ts")).toContain(
      'import { SocketError } from "./socket-error.ts";',
    );
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    const script = `const errors = await import("./lib/errors.ts");
const { Closed } = await import("./lib/shop/closed.ts");
for (const [name, [written, module]] of Object.entries(${JSON.stringify(STDLIB_ERRORS)})) {
  const port = written.split(".").reduce((space, own) => space[own], await import(module));
  const mine = errors["My" + name.replaceAll("::", "")];
  if (!port || Object.getPrototypeOf(mine) !== port) throw new Error(name);
}
const { SocketError } = await import("@blazetrails/ruby-compat");
if (Object.getPrototypeOf(Object.getPrototypeOf(Closed)) !== SocketError) throw new Error("Closed");
const exported = new Set();
const walk = (value, path) => {
  if (value?.prototype instanceof Error) exported.add(path.join("::"));
  if (path.length > 3 || !/object|function/.test(typeof value)) return;
  for (const name of Object.getOwnPropertyNames(value ?? {})) {
    if (/^[A-Z]/.test(name) && name !== "EXCEPTION_TYPE") walk(value[name], [...path, name]);
  }
};
for (const module of ["", "/psych", "/tsort", "/yaml"]) {
  walk({ ...(await import("@blazetrails/ruby-compat" + module)) }, []);
}
console.log([...exported].join("\\n"));`;
    const node = spawnSync("node", ["--input-type=module", "-e", script], {
      cwd,
      encoding: "utf8",
    });
    expect(node).toMatchObject({ status: 0, stderr: "" });
    const inRuby = `core = ObjectSpace.each_object(Class).to_a
%w[ipaddr json net/http open-uri openssl optparse pstore resolv socket tsort yaml zlib].each { |lib| require lib }
puts ARGV.select { |name| (error = Object.const_get(name, false) rescue next) <= Exception && !core.include?(error) }`;
    const ported = spawnSync("ruby", ["-e", inRuby, ...node.stdout.trim().split("\n")], {
      encoding: "utf8",
    });
    expect(ported.stdout.trim().split("\n").sort()).toEqual(names.sort());
  });

  it.runIf(isBuilt)("imports the standard library classes that ruby-compat ports", async () => {
    const names = Object.keys(STDLIB_CLASSES);
    const classes = names.flatMap((name) => {
      const own = `My${name.replaceAll("::", "")}`;
      return [
        `class ${own} < ${name}; end`,
        `class ${own}Now < ::${name}; def initialize(a) = super(a); end`,
      ];
    });
    await write({ "rails/lib/all.rb": classes.join("\n") });
    await scaffold(await appFor(), []);
    expect(await read("lib/all.ts")).not.toContain("TODO");
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    const script = `const all = await import("./lib/all.ts");
for (const [name, [written, module]] of Object.entries(${JSON.stringify(STDLIB_CLASSES)})) {
  const port = written.split(".").reduce((space, own) => space[own], await import(module));
  const mine = all["My" + name.replaceAll("::", "")];
  if (!port || Object.getPrototypeOf(mine) !== port) throw new Error(name);
}`;
    const node = spawnSync("node", ["--input-type=module", "-e", script], {
      cwd,
      encoding: "utf8",
    });
    expect(node).toMatchObject({ status: 0, stderr: "" });
  });

  it.runIf(isBuilt)("writes the mixins and the new action of any class", async () => {
    await write({
      "rails/lib/make_book.rb": `class MakeBook
  include Interactor
  include Singleton
  include Comparable, Helpful
  extend Helpful
  include Rails.application.routes.url_helpers
  include Helpful if ENV["A"]
  class << self
    include Helpful
    include Helpful unless defined?(Gone)
  end
  def new = 1
  def call = 1
  def self.later = include(Gone)
  Pair = Data.define(:a) do
    include Comparable
  end
  String.class_eval { include Gone }
end
class Plain
  include Helpful
end`,
      "rails/lib/helpful.rb": "module Helpful; def help = 1; end",
      "rails/app/controllers/books_controller.rb":
        "class BooksController < ActionController::Base; include Helpful; def initialize = super; def new = 1; end",
    });
    const app = await appFor();
    await scaffold(app, []);
    const book = await read("lib/make-book.ts");
    expect(book.match(/TODO.*/g)).toEqual([
      "TODO lib/make_book.rb:2: Interactor has no known port",
      "TODO lib/make_book.rb:6: include Rails.application.routes.url_helpers",
      "TODO lib/make_book.rb:7: include Helpful",
      "TODO lib/make_book.rb:10: include Helpful",
    ]);
    expect(book).toContain(`  static {
    include(this, Interactor);
    include(this, Singleton);
    include(this, Helpful);
    include(this, Comparable);
    extend(this, Helpful);
    // TODO lib/make_book.rb:6: include Rails.application.routes.url_helpers
    // TODO lib/make_book.rb:7: include Helpful
    extend(this, Helpful);
    // TODO lib/make_book.rb:10: include Helpful
  }`);
    expect(book).toContain("  new(): never {");
    expect(book).toContain("export class Plain {\n  static {\n    include(this, Helpful);\n  }\n}");
    const controller = await read("app/controllers/books-controller.ts");
    expect(controller).toMatch(/constructor\(\) \{[^}]*\}\n\n {2}new\(\): never/);
    await write({
      "port/app/controllers/new-controller.ts": controller.replace(/ {2}constructor[^}]*\}\n/, ""),
    });
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    const script = `const { BooksController } = await import("./app/controllers/new-controller.ts");
if (typeof new BooksController().new !== "function") throw new Error("new");`;
    const node = spawnSync("node", ["--input-type=module", "-e", script], {
      cwd,
      encoding: "utf8",
    });
    expect(node).toMatchObject({ status: 0, stderr: "" });
    const result = await report(app);
    for (const surface of ["action", "method"]) expect(open(result, surface)).toEqual([]);
  });

  it.runIf(isBuilt)("writes an aasm block that scores and typechecks", async () => {
    await write({
      "rails/app/models/application_record.rb":
        "class ApplicationRecord < ActiveRecord::Base; primary_abstract_class; end",
      "rails/app/models/job.rb": `class Job < ApplicationRecord
  include AASM
  aasm column: :aasm_state, timestamps: true do
    state :sleeping, initial: true, before_enter: :warm_up!
    state :running, :cleaning
    after_all_transitions :log_change, -> { 1 }
    event :run, after_commit: :notify_somebody do
      before { log }
      transitions from: :sleeping, to: :running, guard: :capacity?
      transitions from: [:cleaning, :running], to: :sleeping, unless: -> { busy? } do
        success :done!
      end
    end
    FOO.each { |x| state x }
  end
  aasm(:move, namespace: :leg) do
    state :walking, initial: true
    event(:hold) { transitions to: :walking }
  end
  after_save :done!
  with_options(if: :open?) { before_save :warm_up! }
end`,
      "rails/app/models/concerns/stateful.rb": `module Stateful
  extend ActiveSupport::Concern
  included do
    include AASM
    aasm { state :open, initial: true }
  end
end`,
    });
    const app = await appFor();
    await scaffold(app, []);
    const thrown = (line: number) =>
      `(): never => { throw new NotImplementedError("app/models/job.rb:${line}"); }`;
    expect(await read("app/models/job.ts")).toContain(`    include(this, AASM);
    this.aasm({ column: "aasm_state", timestamps: true }, (aasm) => {
      aasm.state("sleeping", { initial: true, beforeEnter: "warmUpBang" });
      aasm.state("running", "cleaning");
      aasm.afterAllTransitions("logChange", ${thrown(6)});
      aasm.event("run", { afterCommit: "notifySomebody" }, (event) => {
        event.before(${thrown(8)});
        event.transitions({ from: "sleeping", to: "running", guard: "isCapacity" });
        event.transitions({ from: ["cleaning", "running"], to: "sleeping", unless: ${thrown(10)} }, (transition) => {
          transition.success("doneBang");
        });
      });
      // TODO app/models/job.rb:14: FOO.each { |x| state x }
    });
    this.aasm("move", { namespace: "leg" }, (aasm) => {
      aasm.state("walking", { initial: true });
      aasm.event("hold", (event) => {
        event.transitions({ to: "walking" });
      });
    });
    this.afterSave(":doneBang");
    this.beforeSave(":warmUpBang", { if: ":isOpen" });
`);
    const cwd = await link();
    const dependencies = { "@blazetrails/aasm": "*", "@blazetrails/activerecord": "*" };
    await write({ "port/package.json": JSON.stringify({ type: "module", dependencies }) });
    const bin = path.join(ROOT, "packages/activerecord-cli/bin/trails-tsc.js");
    const tsc = spawnSync("node", [bin, "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "", stderr: "" });
    const result = await report(app);
    expect(open(result, "models")).toEqual(["Job aasm state { }"]);
    const { models } = result.levels;
    const names = models!.items.map((i) => i.name).filter((n) => / aasm /.test(n));
    expect(names.sort()).toEqual([
      ...[
        "Job aasm event move.hold",
        "Job aasm event run",
        "Job aasm state cleaning",
        "Job aasm state move.walking",
      ],
      ...[
        "Job aasm state running",
        "Job aasm state sleeping",
        "Job aasm state { }",
        "Stateful aasm state open",
      ],
    ]);
  });

  const trailsTsc = (cwd: string) => {
    const bin = path.join(ROOT, "packages/activerecord-cli/bin/trails-tsc.js");
    return spawnSync("node", [bin, "-p", cwd], { cwd: ROOT, encoding: "utf8" });
  };

  it.runIf(isBuilt)("writes the aasm block of a class outside the models", async () => {
    await write({
      "rails/lib/plain.rb": `class Plain
  include AASM
  aasm { state :a, initial: true }
  aasm(:move) do
    state :up
    event(:go) { transitions from: :up, to: :up, guard: :ready? }
  end if true
  def ready? = true
  def self.build = Class.new { aasm { state :hidden } }
end
class Faster < Plain
  aasm { state :b }
end`,
      "rails/app/services/ship/order.rb":
        "module Ship; class Order; include AASM; aasm(column: :s) { state :sent }; end; end",
      "rails/app/controllers/a_controller.rb": "class AController; aasm.states; end",
      "rails/lib/row.rb":
        "class Row < ActiveRecord::Base; include AASM; aasm(column: :s) { state :sent }; end",
    });
    const app = await appFor();
    const shares = async () => {
      const { levels } = await report(app);
      return Object.values(levels).flatMap(({ items }) => items.map((i) => i.name));
    };
    const before = await shares();
    expect(before.filter((name) => name.includes("aasm"))).toEqual([]);
    await scaffold(app, []);
    const plain = await read("lib/plain.ts");
    expect(plain).toContain(`export class Plain {
  declare static aasm: AASMClass["aasm"];

  static {
    include(this, AASM);
    this.aasm((aasm) => {
      aasm.state("a", { initial: true });
    });
    this.aasm("move", (aasm) => {
      aasm.state("up");
      aasm.event("go", (event) => {
        event.transitions({ from: "up", to: "up", guard: "isReady" });
      });
    });
  }`);
    expect(plain).toContain(`    this.aasm((aasm) => {
      aasm.state("b");
    });`);
    expect(plain).not.toContain("hidden");
    expect(await read("app/services/ship/order.ts")).toContain('this.aasm({ column: "s" }, ');
    expect(await read("app/controllers/a-controller.ts")).not.toContain("aasm");
    expect(await read("lib/row.ts")).toContain('this.aasm({ column: "s" }, ');
    expect(trailsTsc(await link())).toMatchObject({ status: 0, stdout: "", stderr: "" });
    expect(await shares()).toEqual(before);
  });

  it.runIf(isBuilt)("writes models that name each other by path, which typecheck", async () => {
    await write({
      "rails/app/models/shop/shelf.rb": `class Shop::Shelf < ActiveRecord::Base
  has_many :boxes, class_name: "::Home::Box"
  def first_box = 1
end`,
      "rails/app/models/home/shelf.rb": "class Home::Shelf < ActiveRecord::Base; end",
      "rails/app/models/home/box.rb": `class Home::Box < ActiveRecord::Base
  belongs_to :shelf, class_name: "::Shop::Shelf"
  has_many :siblings, through: :shelf, source: :boxes
  belongs_to :gone, class_name: "::Gone::Shelf"
end`,
    });
    const app = await appFor();
    await scaffold(app, []);
    await write({
      "port/app/models/reads.ts": `import { Box } from "./home/box.js";
const shelf = await new Box().shelf;
export const first = shelf?.boxes.first().then((box) => box?.isNewRecord());
export const method = shelf?.firstBox();
export const sibling = new Box().siblings.first().then((other) => other?.isNewRecord());
export const wrong: string = shelf?.boxes;
`,
    });
    const { stderr } = trailsTsc(await link());
    expect(stderr.match(/error TS\d+/g)).toEqual(["error TS2322"]);
    expect(stderr).toContain("reads.ts(6,");
  });

  it.runIf(isBuilt)("writes overrides with other keywords that typecheck", async () => {
    await write({
      "rails/lib/memory.rb": `class Memory
  def import(source, keep_newer: false) = 1
  def self.build(size: 1) = 1
  def find(id, lock: false) = 1
  def close(force: false) = 1
  def open(force:) = 1
  def lock(id:, force:) = 1
  if RUBY_VERSION > "3"
    def sync(source) = 1
  else
    def sync(source, dry_run: false) = 1
  end
end`,
      "rails/lib/named_memory.rb": "class NamedMemory < Memory; def name = 1; end",
      "rails/lib/shared_memory.rb": `class SharedMemory < NamedMemory
  def import(source, recopy: false) = 1
  def self.build(shared: true, **rest) = 1
  def find(id, lock: true, wait: 1) = 1
  def close(reason:) = 1
  def open(reason:) = 1
  def lock(id:, reason:) = 1
  def sync(source, lazy: false) = 1
end
class CloudMemory < SharedMemory
  def import(source, region: nil) = 1
  def open(region:) = 1
  def lock(region:) = 1
end`,
    });
    await scaffold(await appFor(), []);
    const shared = await read("lib/shared-memory.ts");
    expect(
      shared.match(/^ {2}(static )?(import|build|find|close|open|lock|sync)\(.*(?=\): never)/gm),
    ).toEqual([
      "  static build({ shared = true, ...rest }: { shared?: unknown; [key: string]: unknown; size?: unknown } = {}",
      "  import(source: unknown, { recopy = false }: { recopy?: unknown; keepNewer?: unknown } = {}",
      "  find(id: unknown, { lock = true, wait = 1 }: { lock?: unknown; wait?: unknown } = {}",
      "  close({ reason }: { reason: unknown; force?: unknown }",
      "  open({ reason }: { reason?: unknown; force?: unknown }",
      "  lock({ id, reason }: { id: unknown; reason?: unknown }",
      "  sync(source: unknown, { lazy = false }: { lazy?: unknown; dryRun?: unknown } = {}",
      "  import(source: unknown, { region = null }: { region?: unknown; recopy?: unknown; keepNewer?: unknown } = {}",
      "  open({ region }: { region: unknown; reason?: unknown; force?: unknown }",
      "  lock({ region }: { region?: unknown; id?: unknown; reason?: unknown }",
    ]);
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
  });

  it.runIf(isBuilt)("writes overrides that need more arguments that typecheck", async () => {
    await write({
      "rails/lib/memory.rb": `class Memory
  def close = 1
  def find(id) = 1
  def self.build(size: 1) = 1
  def each(&block) = 1
  def scan(*ids) = 1
  def read(id, count = 1) = 1
  def move(id) = 1
  def drop(_rest) = 1
end`,
      "rails/lib/named_memory.rb": "class NamedMemory < Memory; def find(id) = 1; end",
      "rails/lib/shared_memory.rb": `class SharedMemory < NamedMemory
  def close(reason:) = 1
  def find(id, scope) = 1
  def self.build(owner, name, size: 1) = 1
  def each(from, to, &block) = 1
  def scan(id, scope) = 1
  def read(id, count, unit = 1) = 1
  def move(id, to, *rest) = 1
  def drop(id, to) = 1
end`,
      "rails/lib/other.rb": "class Other; def close(a, b) = 1; def find(a, b) = 1; end",
    });
    await scaffold(await appFor(), []);
    const signatures = async (file: string) =>
      (await read(file)).match(/^ {2}(static )?\w+\(.*(?=: never)/gm);
    expect(await signatures("lib/memory.ts")).toEqual([
      "  static build({ size = 1 }: { size?: unknown } = {}, ..._rest: unknown[])",
      "  close(..._rest: unknown[])",
      "  find(id: unknown, ..._rest: unknown[])",
      "  each(block?: (...args: unknown[]) => unknown, ..._rest: unknown[])",
      "  scan(...ids: unknown[])",
      "  read(id: unknown, count: unknown = 1)",
      "  move(id: unknown, ..._rest: unknown[])",
      "  drop(_rest: unknown, ..._rest_: unknown[])",
    ]);
    expect(await signatures("lib/named-memory.ts")).toEqual([
      "  find(id: unknown, ..._rest: unknown[])",
    ]);
    expect(await signatures("lib/shared-memory.ts")).toEqual([
      "  static build(owner: unknown, name: unknown, { size = 1 }: { size?: unknown } = {})",
      "  close({ reason }: { reason: unknown })",
      "  find(id: unknown, scope: unknown)",
      "  each(from: unknown, to: unknown, block?: (...args: unknown[]) => unknown)",
      "  scan(id: unknown, scope: unknown)",
      "  read(id: unknown, count: unknown, unit: unknown = 1)",
      "  move(id: unknown, to: unknown, ...rest: unknown[])",
      "  drop(id: unknown, to: unknown)",
    ]);
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
  });

  it.runIf(isBuilt)("writes options in the place of a block that typecheck", async () => {
    await write({
      "rails/lib/memory.rb": `class Memory
  def run(&block) = 1
  def self.build(id, &block) = 1
  def each(&block) = 1
  def close(force: false) = 1
end
class SharedMemory < Memory
  def run(force: false, &block) = 1
  def self.build(id, reason:, &block) = 1
  def each(&block) = 1
  def close(&block) = 1
end
class CloudMemory < Memory
  def run(reason:) = 1
end
class ColdMemory < SharedMemory
  def run(&block) = 1
end`,
    });
    await scaffold(await appFor(), []);
    const source = await read("lib/memory.ts");
    expect(source.match(/^ {2}(static )?\w+\(.*(?=: never)/gm)).toEqual([
      "  static build(id: unknown, block?: ((...args: unknown[]) => unknown) | object)",
      "  run(block?: ((...args: unknown[]) => unknown) | object)",
      "  each(block?: (...args: unknown[]) => unknown)",
      "  close({ force = false }: { force?: unknown } = {})",
      "  static build(id: unknown, { reason }: { reason: unknown }, block?: (...args: unknown[]) => unknown)",
      "  run({ force = false }: { force?: unknown } = {}, block?: (...args: unknown[]) => unknown)",
      "  each(block?: (...args: unknown[]) => unknown)",
      "  close(block?: ((...args: unknown[]) => unknown) | object)",
      "  run({ reason }: { reason: unknown })",
      "  run(block?: ((...args: unknown[]) => unknown) | object)",
    ]);
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
  });

  it.runIf(isBuilt)("looks a superclass up outside its own class", async () => {
    const ring = (name: string) =>
      `class ${name} < Base; def turn(a: 1) = 1; class Base < ${name}; def turn(b: 1) = 1; end; end`;
    await write({
      "rails/lib/ring.rb": ring("Ring"),
      "rails/lib/shop/ring.rb": `module Shop; ${ring("Ring")}; end`,
      "rails/lib/shop/base.rb": "module Shop; class Base; def turn(c: 1) = 1; end; end",
      "rails/lib/shop_base.rb": "class ShopBase; end",
      "rails/lib/z.rb":
        "module Z; class Base < Shop::Base; end; class ShopBase < ::ShopBase; end; end",
    });
    await scaffold(await appFor(), []);
    expect(await read("lib/ring.ts")).toMatch(
      /declare const Base_: any;\n\nexport class Ring extends Base_ \{[^]*class Base extends Ring \{/,
    );
    expect(await read("lib/shop/ring.ts")).toMatch(
      /import \* as Base_ from "\.\/base\.ts";\n\nexport class Ring extends Base_\.Base \{[^]*class Base extends Ring \{/,
    );
    const spaces = (await read("lib/z.ts")).match(/import \* as \w+|extends .*(?= \{)/g);
    expect(spaces).toEqual([
      "import * as ShopBase__",
      "import * as ShopBase_",
      "extends ShopBase_.Base",
      "extends ShopBase__.ShopBase",
    ]);
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    const script = 'await import("./lib/shop/ring.ts");';
    const node = spawnSync("node", ["--input-type=module", "-e", script], {
      cwd,
      encoding: "utf8",
    });
    expect(node).toMatchObject({ status: 0, stderr: "" });
  });

  it.runIf(isBuilt)("nests a class where one it descends from does", async () => {
    const scoped = (name: string, base: string, scope: string, more = "") =>
      `class ${name} < ${base}; class Scope < ${scope}; def resolve = scope.all; end; ${more}; end`;
    await write({
      "rails/app/policies/application_policy.rb":
        "class ApplicationPolicy; class Scope; def resolve = 1; end; class Error < StandardError; end; end",
      "rails/app/policies/book_policy.rb":
        scoped("BookPolicy", "ApplicationPolicy", "ApplicationPolicy::Scope", "class Row; end") +
        "\nclass Book; end",
      "rails/app/policies/admin/novel_policy.rb": `module Admin; ${scoped("NovelPolicy", "BookPolicy", "Scope", "class Row; def a = 1; end")}; end`,
      "rails/app/policies/old_policy.rb": "class OldPolicy; class Scope; def resolve = 1; end; end",
      "rails/app/policies/new_policy.rb": scoped("NewPolicy", "OldPolicy", "OldPolicy::Scope"),
      "port/app/policies/old-policy.ts":
        "export class OldPolicy {}\nexport class Scope { resolve(): unknown { return 1; } }\n",
    });
    await scaffold(await appFor(), []);
    const book = await read("app/policies/book-policy.ts");
    expect(book.match(/^import .*Policy.*$/gm)).toEqual([
      'import { ApplicationPolicy } from "./application-policy.ts";',
    ]);
    expect(book).toContain(
      "  static Scope = class extends ApplicationPolicy.Scope {\n    resolve(",
    );
    expect(await read("app/policies/application-policy.ts")).toMatch(
      / {2}static Scope = class \{[^]*\nexport class Error extends /,
    );
    const novel = await read("app/policies/admin/novel-policy.ts");
    expect(novel).toContain("static Scope = class extends BookPolicy.Scope {");
    expect(novel).toContain("static Row: any = class {");
    expect(await read("app/policies/new-policy.ts")).toMatch(
      /import \{ OldPolicy, Scope \} from[^]* static Scope = class extends Scope \{/,
    );
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    const script = `import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { PolicyFinder } from "@blazetrails/pundit";
import { Book, BookPolicy } from "./app/policies/book-policy.ts";
constSet(TopLevel, "Book", Book); constSet(TopLevel, "BookPolicy", BookPolicy);
console.log(new PolicyFinder(Book).scope() === BookPolicy.Scope);`;
    const args = ["--input-type=module", "-e", script];
    const node = spawnSync("node", args, { cwd, encoding: "utf8" });
    expect(node).toMatchObject({ status: 0, stdout: "true\n" });
  });

  it.runIf(isBuilt)("writes Sorbet's structs and enums as TypeScript", async () => {
    await write({
      "rails/Gemfile.lock": "GEM\n  specs:\n    sorbet-runtime (0.5)\n",
      "rails/app/models/kind.rb": `class Kind < T::Enum
  enums do
    Paper = new("paper")
    Ink = new
  end
  def nice? = true
end
class Size < T::Enum; enums { One = new(1) }; end`,
      "rails/app/models/page.rb": `class Page < T::Struct
  extend T::Sig
  const :number, Integer
  prop :kind, T.nilable(Kind)
  prop :delete, T::Array[T.any(String, Size)], default: []
  prop :by_day, T::Hash[Symbol, T::Boolean], default: { a_b: true }
  prop :at, T.nilable(Time)
  prop :title, String, default: "none"
  def title = 1
  prop :made, Float, factory: -> { rand }
  sig { returns(String) }
  def label = "a"
end`,
    });
    await scaffold(await appFor(), []);
    const [page, kind] = [await read("app/models/page.ts"), await read("app/models/kind.ts")];
    expect(page + kind).not.toMatch(/sorbet|\bT\b|\bsig\b/i);
    expect(page).toContain(`export class Page {
  readonly number: number;
  kind: Kind | null;
  delete: (string | Size)[];
  byDay: Record<string, boolean>;
  at: unknown;
  _title: string;
  made: number;
`);
    expect(page).toContain("label(): never {");
    expect(kind).toContain(`export const Size = {
  One: 1,
} as const;

export type Size = (typeof Size)[keyof typeof Size];`);
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    const script = `import { Page } from "./app/models/page.ts";
import { Kind } from "./app/models/kind.ts";
const page = new Page({ number: 1, kind: Kind.Ink, made: 2 });
console.log(JSON.stringify(page));
try { new Page({ number: 1 }); } catch (e) { console.log(e.message); }`;
    const args = ["--input-type=module", "-e", script];
    const node = spawnSync("node", args, { cwd, encoding: "utf8" });
    expect(node).toMatchObject({
      status: 0,
      stdout:
        '{"number":1,"kind":"ink","delete":[],"byDay":{"a_b":true},"at":null,"_title":"none","made":2}\napp/models/page.rb:10\n',
    });
    expect(open(await report(await appFor()), "api")).toEqual([]);
  });

  it("keeps the files that exist and fills in the rest", async () => {
    await write({ ...RAILS, "port/app/models/customer.ts": "export class Customer {}\n" });
    const disabled = { reason: "gone" };
    const exclude = [{ path: "app/controllers/**", reason: "gone" }];
    const levels = { controllers: { exclude }, jobs: { disabled }, tests: { disabled } };
    const app = await appFor("rails", { levels });
    await scaffold(app, []);
    expect(await read("app/models/customer.ts")).toBe("export class Customer {}\n");
    expect(await readdir(path.join(dir, "port/app"))).toEqual(["models"]);
    expect(await readdir(path.join(dir, "port"))).toEqual(["app", "db", "lib"]);
    await rm(path.join(dir, "port/app/models/order.ts"));
    await scaffold(app, []);
    expect(lines.slice(-2)).toEqual(["wrote app/models/order.ts", "port: 1 file(s) scaffolded"]);
    await expect(scaffold(app, ["--force"])).rejects.toThrow("unknown argument --force");
  });

  it("writes the migrations and the schema of each database", async () => {
    const kept = "db/statsSync-migrate/1_create_runs.ts";
    await write({ ...RAILS, ...DATABASES, [`port/${kept}`]: "" });
    const schema = {
      databases: { stats: "statsSync" },
      exclude: [
        { path: "db/hub/**", reason: "gone" },
        { path: "db/migrate/**", item: "20240103000000_shelve_books.rb", reason: "gone" },
      ],
    };
    const app = await appFor("rails", { levels: { schema } });
    await scaffold(app, []);
    expect((await readdir(path.join(dir, "port/db"))).sort()).toEqual([
      "hub_schema.ts",
      "migrate",
      "runs.ts",
      "schema.ts",
      "statsSync-migrate",
      "statsSync_schema.ts",
    ]);
    expect(await read(kept)).toBe("");
    expect(await read("db/statsSync_schema.ts")).toContain("// Written from db/stats_schema.rb");
    expect((await readdir(path.join(dir, "port/db/migrate"))).sort()).toEqual([
      "20240101000000_create_books.ts",
      "20240102000000_backfill_books.catalog.ts",
      "20240104000000_drop_shelves.ts",
    ]);
    const { schema: level } = (await report(app)).levels;
    expect(level).toMatchObject({ score: 100, excluded: 2 });
    await rm(path.join(dir, "port", kept));
    await rm(path.join(dir, "port/db/schema.ts"));
    lines.length = 0;
    await scaffold(app, []);
    expect(lines.slice(1)).toEqual([
      "wrote db/schema.ts",
      "wrote db/statsSync_migrate/001_create_runs.ts",
      "port: 2 file(s) scaffolded",
    ]);
    expect((await report(app)).levels.schema).toMatchObject({ score: 100 });
  });

  it("translates a migration's body or throws its line", async () => {
    await write({ ...RAILS, ...DATABASES });
    await scaffold(await appFor(), []);
    expect(await read("db/migrate/20240101000000_create_books.ts"))
      .toBe(`import { Migration } from "@blazetrails/activerecord";
import type { PostgreSQLAdapter } from "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";

export class CreateBooks extends Migration.get(7.1)<PostgreSQLAdapter> {
  static {
    this.disableDdlTransactionBang();
  }

  async up(): Promise<void> {
    await this.createTable("books", { id: "uuid", default: () => "gen_random_uuid()" }, (t) => {
      t.string("title", "subtitle", { null: false, limit: 40 });
      t.jsonb("settings", { default: {} });
      t.references("author", { null: false, foreignKey: { toTable: "people", onDelete: "cascade" } });
      t.timestamps();
    });
    await this.changeTable("books", { bulk: true }, async (t) => {
      await t.rename("title", "name");
      await t.remove("subtitle", { type: "string" });
      await t.changeDefault("settings", { dark_mode: true });
      await t.removeExclusionConstraint(undefined, { name: "overlap" });
    });
    await this.addIndex("books", ["name", "author_id"], { unique: true, order: { name: "desc" }, algorithm: "concurrently" });
    await this.execute("UPDATE books\\n  SET name = ''\\n");
  }

  async down(): Promise<void> {
    await this.removeReference("books", "author", { null: false, foreignKey: true, index: false });
    await this.removeForeignKey("books", undefined, { column: "author_id" });
    await this.removeColumn("books", "name", "string", { null: false, default: "" });
    await this.changeColumnDefault("books", "name", { from: null, to: "x" });
    await this.changeColumnDefault("books", "settings", { from: {}, to: { dark_mode: true } });
    await this.renameEnumValue("mood", { from: "sad", to: "blue" });
    await this.dropTable("books", { ifExists: true });
  }
}
`);
    const backfill = "db/migrate/20240102000000_backfill_books.catalog";
    expect(await read(`${backfill}.ts`)).toMatch(
      new RegExp(`get\\(8.1\\) .*\n.*up\\(.*\n.*"${backfill}.rb:2".*\n  }\n\n.*down.*{\n  }\n}`),
    );
    expect((await report(await appFor())).levels.schema).toMatchObject({ score: 100 });
    for (const [file, line] of [
      ["migrate/20240103000000_shelve_books", 2],
      ["migrate/20240104000000_drop_shelves", 1],
      ["hub/002_create_hubs", 3],
    ]) {
      const error = `throw new NotImplementedError("db/${file}.rb:${line}");`;
      const source = await read(`db/${file}.ts`);
      expect(source.match(/^ {4}\S.*/gm)).toEqual([`    ${error}`]);
    }
    expect(await read("db/migrate/20240104000000_drop_shelves.ts")).toContain("class DropShelves ");
  });

  it("writes an infinite or NaN default", async () => {
    const columns = `t.float "f", default: ::Float::INFINITY
    t.float "g", default: -::Float::INFINITY
    t.float "n", default: ::Float::NAN
    t.float "l", default: [::Float::INFINITY, 1.5], array: true
    t.date "d", default: -::Float::INFINITY
    t.datetime "t", default: ::Float::INFINITY`;
    await write({
      "rails/Gemfile.lock": RAILS["rails/Gemfile.lock"],
      "rails/db/schema.rb": `ActiveRecord::Schema[8.0].define(version: 2026_01_02_030405) do
  create_table "a", force: :cascade do |t|
    ${columns}
  end
end
`,
      "rails/db/migrate/20260102030405_create_a.rb": `class CreateA < ActiveRecord::Migration[8.0]
  def change
    create_table "a" do |t|
    ${columns}
    end
    change_column_default :a, :f, from: -Float::INFINITY, to: Float::NAN
  end
end
`,
    });
    const app = await appFor();
    await scaffold(app, []);
    const written = [
      't.float("f", { default: Infinity });',
      't.float("g", { default: -Infinity });',
      't.float("n", { default: NaN });',
      't.float("l", { default: [Infinity, 1.5], array: true });',
      't.date("d", { default: -Infinity });',
      't.datetime("t", { default: Infinity });',
    ];
    const migration = await read("db/migrate/20260102030405_create_a.ts");
    for (const source of [await read("db/schema.ts"), migration]) {
      expect(source.match(/\bt\..*/g)).toEqual(written);
    }
    expect(migration).toContain(
      'await this.changeColumnDefault("a", "f", { from: -Infinity, to: NaN });',
    );
    expect((await report(app)).levels.schema).toMatchObject({ score: 100 });
  });

  it("writes a range or byte default, and imports Range for it", async () => {
    const columns = String.raw`t.int4range "i", default: 1...10
    t.int8range "l", default: 1..9223372036854775807
    t.daterange "d", default: "2024-01-01"...::Float::INFINITY
    t.binary "b", default: "\e\x00\xFF"`;
    await write({
      "rails/Gemfile.lock": RAILS["rails/Gemfile.lock"],
      "rails/db/schema.rb": `ActiveRecord::Schema[8.0].define(version: 2026_01_02_030405) do
  create_table "a" do |t|
    ${columns}
  end
end
`,
      "rails/db/migrate/20260102030405_create_a.rb": `class CreateA < ActiveRecord::Migration[8.0]
  def change
    create_table "a" do |t|
    ${columns}
    end
  end
end
`,
    });
    const app = await appFor();
    await scaffold(app, []);
    const migration = await read("db/migrate/20260102030405_create_a.ts");
    const schema = await read("db/schema.ts");
    for (const source of [schema, migration]) {
      expect(source.match(/\bt\..*/g)).toEqual([
        't.int4range("i", { default: new Range(1, 10, true) });',
        't.int8range("l", { default: new Range(1, 9223372036854775807n) });',
        't.daterange("d", { default: new Range("2024-01-01", null, true) });',
        't.binary("b", { default: new Uint8Array([27, 0, 255]) });',
      ]);
    }
    expect(migration).toContain('import { Migration, Range } from "@blazetrails/activerecord";');
    expect(schema).toContain('import { Range, Schema } from "@blazetrails/activerecord";');
    expect((await report(app)).levels.schema).toMatchObject({ score: 100 });
  });

  it.runIf(isBuilt)("writes an override of a ported property or accessor as one", async () => {
    await write({
      "rails/app/models/missing_page.rb": `class MissingPage < StandardError
  def message = "no page"
  def page = 1
end
`,
      "rails/app/models/missing_cover.rb": `class MissingCover < MissingPage
  def message = "no cover"
  def page = 2
end
`,
      "rails/app/models/shelf.rb": `class Shelf < ActiveRecord::Base
  def self.table_name = "shelves"
  def self.table_name=(value)
  end
end
`,
      "rails/app/models/book.rb":
        "class Book < ActiveRecord::Base; def self.table_name=(value); end; end",
      "rails/app/channels/page_channel.rb":
        "class PageChannel < ActionCable::Channel::Base; def extract_action(data) = 1; end",
      "rails/app/models/page.rb": `class Page < ActiveRecord::Base
  def self.table_name = 1
  def id = 1
end
class Cover < ActiveRecord::Base; def id=(value); end; end
class Spine < Cover; def id = 1; end
class Edge < Page; def id = 1; end
class Plate < ActiveRecord::Base; def self.model_name = 1; end
`,
      "rails/app/mailers/page_mailer.rb":
        "class PageMailer < ActionMailer::Base; def self.delivery_method = :file; end",
      "rails/app/models/leaf.rb": `class Leaf < ActiveRecord::Base
  def self.table_name(scope = nil) = "leaves"
  class Missing < StandardError; def message = "no leaf"; end
end
class Twig < Page; def self.table_name(scope = nil) = "twigs"; end
`,
      "rails/app/controllers/base_controller.rb": `class BaseController < ActionController::Base
  def status; end
  private
  def response_body = 1
  def response_body=(body); end
  def content_type=(type); end
end
`,
      "rails/app/controllers/orders_controller.rb": `class OrdersController < BaseController
  def status; end
  def response_body; end
  def index; end
  private def content_type=(type); end
end
`,
    });
    const app = await appFor();
    const cwd = await link();
    await scaffold(app, []);
    const NOTED_ID = [
      "// @ts-expect-error id is a property of ActiveRecord::Base",
      "get id(): never",
      "set id(value: any)",
    ];
    const members = async (file: string) =>
      (await read(file))
        .match(/^(?: {2}|(?=\/\/))(\/\/ @ts.*|\w.*(?= \{$))/gm)!
        .map((line) => line.trim());
    expect(await members("app/models/missing-page.ts")).toEqual([
      "get message(): never",
      "set message(value: any)",
      "page(): never",
    ]);
    expect(await members("app/models/missing-cover.ts")).toEqual([
      "get message(): never",
      "set message(value: any)",
      "page(): never",
    ]);
    expect(await members("app/models/shelf.ts")).toEqual([
      "static get tableName(): never",
      "static set tableName(value: unknown)",
    ]);
    expect(await members("app/channels/page-channel.ts")).toEqual([
      "// @ts-expect-error extractAction is private in ActionCable::Channel::Base",
      "extractAction(data: unknown): never",
    ]);
    expect(await members("app/models/page.ts")).toEqual([
      "static get tableName(): never",
      "static set tableName(value: any)",
      ...NOTED_ID,
      "setId(value: unknown): never",
      ...NOTED_ID,
      "get id(): never",
      "set id(value: any)",
      "static get modelName(): never",
      "static set modelName(value: any)",
    ]);
    expect(await members("app/mailers/page-mailer.ts")).toEqual([
      "static get deliveryMethod(): never",
      "static set deliveryMethod(value: any)",
    ]);
    expect(await members("app/models/leaf.ts")).toEqual([
      "// @ts-expect-error tableName is an accessor of ActiveRecord::Base",
      "static tableName(scope: unknown = null): never",
      "get message(): never",
      "set message(value: any)",
      "// @ts-expect-error tableName is an accessor of Page",
      "static tableName(scope: unknown = null): never",
    ]);
    expect(await members("app/controllers/base-controller.ts")).toEqual([
      "// @ts-expect-error status is an accessor of ActionController::Base",
      "status(): never",
      "get responseBody(): never",
      "set responseBody(body: unknown)",
      "setContentType(type: unknown): never",
    ]);
    expect(await members("app/controllers/orders-controller.ts")).toEqual([
      "status(): never",
      "// @ts-expect-error responseBody is an accessor of BaseController",
      "responseBody(): never",
      "index(): never",
      "setContentType(type: unknown): never",
    ]);
    expect(await members("app/models/book.ts")).toEqual([
      "static setTableName(value: unknown): never",
    ]);
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    const script = `${BOOT}const { Page, Plate } = await import("./app/models/page.ts");
const { PageMailer } = await import("./app/mailers/page-mailer.ts");
Page.tableName = "leaves";
PageMailer.deliveryMethod = "test";
const writeFromUser = (name, value) => process.stdout.write(name + value + " ");
Object.create(Page.prototype, { _attributes: { value: { writeFromUser } } }).id = 51;
process.stdout.write(Page._tableName + " " + PageMailer.__class_attr_deliveryMethod + " ");
try { Plate.modelName = 1; } catch (e) { process.stdout.write(e.name + " "); }
try { PageMailer.deliveryMethod; } catch (e) { process.stdout.write(e.message); }`;
    const node = spawnSync("node", ["--input-type=module", "-e", script], {
      cwd,
      encoding: "utf8",
    });
    expect(node).toMatchObject({
      stderr: "",
      stdout: "id51 leaves test TypeError app/mailers/page_mailer.rb:1",
    });
    for (const level of Object.values((await report(app)).levels)) {
      expect(level.items.filter((i) => i.status !== "matched")).toEqual([]);
    }
  });

  it.runIf(isBuilt)("writes an override of a ported method with the Ruby parameters", async () => {
    await write({
      "rails/app/models/missing_page.rb": `class MissingPage < StandardError
  def detailed_message(highlight: false) = "x"
  def full_message(one, (two, three), four = 4, *) = "y"
end
class MissingCover < MissingPage; def detailed_message(page, highlight:, **rest, &block) = "z"; end
class MissingLeaf < StandardError
  def detailed_message(**) = "w"
  def full_message = "v"
  def self.exception(page, title = nil, *rest, last) = 1
end
`,
      "rails/app/models/page.rb": `class Page < ActiveRecord::Base
  def self.find_by(title, *rest) = 1
  def self.transaction(a, b, c, d, e) = 1
  def save(validate, touch:, &block) = 1
  def reload(options = nil) = 1
  def to_param = 1
end
`,
      "rails/app/models/props.rb": `class Props < InertiaRails::PropsResolver
  def self.serializer?(value, other) = 1
end
class DeferredProps < Props; def self.serializer?(value) = 2; end
`,
    });
    const app = await appFor();
    const cwd = await link();
    await scaffold(app, []);
    const signatures = async (file: string) =>
      (await read(file)).match(/^ *(\/\/ @ts.*|(static )?\w+\(.*(?= \{$))/gm)!.map((l) => l.trim());
    expect(await signatures("app/models/missing-page.ts")).toEqual([
      "detailedMessage({ highlight = false }: any = {}, ..._rest: any[]): never",
      "fullMessage(one: unknown, [two, three]: unknown[], four: unknown = 4, ...args: unknown[]): never",
      "detailedMessage(page?: any, { highlight, ...rest }: any = {}, block?: any): never",
      "static exception(page: unknown, title: unknown = null, ...rest: unknown[] /* last: unknown */): never",
      "detailedMessage({ ...options }: { [key: string]: unknown } = {}): never",
      "fullMessage(): never",
    ]);
    expect(await signatures("app/models/page.ts")).toEqual([
      "static findBy(title: unknown, ...rest: unknown[]): never",
      "static transaction(a?: any, b?: any, c?: any, d?: any, e?: any): never",
      "save(validate?: any, { touch }: any = {}, block?: any): never",
      "reload(options: unknown = null): never",
      "toParam(): never",
    ]);
    expect(await signatures("app/models/props.ts")).toEqual([
      "// @ts-expect-error isSerializer has another signature in InertiaRails::PropsResolver",
      "static isSerializer(value: unknown, other: unknown): never",
      "static isSerializer(value: unknown): never",
    ]);
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    for (const level of Object.values((await report(app)).levels)) {
      expect(level.items.filter((i) => i.status !== "matched")).toEqual([]);
    }
  });

  it("writes an older schema as the current version reads it", async () => {
    const schemaRb = `ActiveRecord::Schema.define(version: 2019_01_02_030405) do
  create_table "posts", force: :cascade do |t|
    t.datetime "sent_at"
    t.string "slug", default: SLUG
    t.timestamps
  end
end`;
    const lock = "GEM\n  specs:\n    activerecord (6.1.0)\n";
    await write({ "rails/db/schema.rb": schemaRb, "rails/Gemfile.lock": lock });
    const app = await appFor();
    await scaffold(app, []);
    const schema = await read("db/schema.ts");
    expect(schema).toMatch(/"sent_at", { precision: null }\);\n +\/\/ TODO db\S+:4: string/);
    expect(open(await report(app), "schema")).toEqual(["posts.slug"]);
  });

  it.runIf(existsSync(WRITEBOOK))("starts writebook at 100% of its models and schema", async () => {
    const app = await appFor(WRITEBOOK);
    await scaffold(app, []);
    const result = await report(app);
    expect(result.surfaces).toMatchObject({ models: { score: 100 } });
    expect(result.levels.schema).toMatchObject({ score: 100 });
    expect(await read("db/migrate/20240625202351_add_theme_to_book.ts")).toContain(
      'new NotImplementedError("db/migrate/20240625202351_add_theme_to_book.rb:2")',
    );
  });

  it.skipIf(!isBuilt || !existsSync(WRITEBOOK)).each([
    { root: "rails", loaded: ["admin/application-record", "entry", "shelf", "tag", "post"] },
    { root: WRITEBOOK, loaded: ["access", "book", "picture"] },
  ])("writes files of $root that typecheck and models that load", async ({ root, loaded }) => {
    await write({ ...RAILS, ...DATABASES });
    const macros = { has_markdown: ["strict_loading"], positioned_within: ["association"] };
    await scaffold(await appFor(root, { levels: { models: { macros } } }), []);
    const cwd = await link();
    const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", cwd], { cwd: ROOT, encoding: "utf8" });
    expect(tsc).toMatchObject({ status: 0, stdout: "" });
    const script = loaded.reduce(
      (all, f) => `${all}await import("./app/models/${f}.ts");`,
      root === "rails" ? `${BOOT}${RESOLVED}` : BOOT,
    );
    const node = spawnSync("node", ["--input-type=module", "-e", script], {
      cwd,
      encoding: "utf8",
    });
    expect(node).toMatchObject({ status: 0, stderr: "" });
  });
});
