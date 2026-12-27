import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../lib/app-compare.js";
import { resolveApp, type App } from "../lib/load-config.js";
import type { Report } from "../lib/report.js";
import { scaffold } from "../lib/scaffold.js";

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
      'acceptsNestedAttributesFor("comments", { rejectIf: "all_blank" })',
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
    const missing = result.levels.schema!.items.filter((i) => i.status !== "matched");
    expect(missing.map((i) => i.kind)).toEqual(Array(7).fill("migration"));
  });

  it.skipIf(!isBuilt || !existsSync(WRITEBOOK)).each([
    { root: "rails", loaded: ["admin/application-record", "entry", "shelf", "tag", "post"] },
    { root: WRITEBOOK, loaded: ["access", "book", "picture"] },
  ])("writes files of $root that typecheck and models that load", async ({ root, loaded }) => {
    await write(RAILS);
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
