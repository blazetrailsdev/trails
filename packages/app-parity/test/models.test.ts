import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractRuby, readInflections, type RubyMacro } from "../lib/app-compare.js";
import { snakeToCamel } from "../lib/conventions.js";
import { resolveLevels } from "../lib/levels.js";
import {
  camelizeKeys,
  compareMacros,
  compareModels,
  modelColumns,
  tsMacros,
  untagged,
} from "../lib/models.js";

const WRITEBOOK = path.join(import.meta.dirname, "../../../vendor/writebook/v1.2.9");
const NON_LITERAL = "<non-literal>";

const PORT = path.join(import.meta.dirname, "../../../examples/electron-writebook");
const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;

async function macros(source: string): Promise<unknown[]> {
  const dir = await mkdtemp(path.join(tmpdir(), "app-parity-models-"));
  try {
    await mkdir(path.join(dir, "app/models"), { recursive: true });
    const post = `class Post < ApplicationRecord\n${source}\nend\n`;
    await writeFile(path.join(dir, "app/models/post.rb"), post);
    const files = await extractRuby({ rubyRoot: dir, levels: resolveLevels() });
    const { models } = files["app/models/post.rb"];
    return models!.Post.map(({ macro, name, options }) => [macro, name, options]);
  } finally {
    await rm(dir, { recursive: true });
  }
}

describe.runIf(hasRuby)("the model macros of a Rails app", () => {
  it("records one row per name, with literal options", async () => {
    const length = { in: { $range: [1, 5, false] }, minimum: 3 };
    expect(
      await macros(`
        has_many :comments, -> { order(:id) }, dependent: :destroy, class_name: "Note"
        has_and_belongs_to_many :tags
        validates :title, "body", presence: true, length: { in: 1..5, minimum: 3 }
        validates_presence_of :slug
        validates_with SlugValidator, fields: %i[ slug title ], **OPTIONS
        validate { errors.add(:base, "no") }
        delegate :host, :port, to: :request, prefix: true, allow_nil: nil
        has_many_attached :images
        has_rich_text :body, encrypted: true
        store :settings, accessors: [ :color, "size" ], coder: JSON
        store_accessor :settings, :theme, :font, prefix: :ui
        serialize :data, JSON
        include Searchable, Post::Taggable
        has_secure_password
        has_secure_password :pin, validations: false
      `),
    ).toEqual([
      ["has_many", "comments", { scope: "<lambda>", dependent: "destroy", class_name: "Note" }],
      ["has_and_belongs_to_many", "tags", {}],
      ["validates", "title", { presence: true, length }],
      ["validates", "body", { presence: true, length }],
      ["validates_presence_of", "slug", {}],
      ["validates_with", "SlugValidator", { fields: ["slug", "title"], "**": NON_LITERAL }],
      ["validate", NON_LITERAL, {}],
      ["delegate", "host", { to: "request", prefix: true, allow_nil: null }],
      ["delegate", "port", { to: "request", prefix: true, allow_nil: null }],
      ["has_many_attached", "images", {}],
      ["has_rich_text", "body", { encrypted: true }],
      ["store", "settings", { accessors: ["color", "size"], coder: NON_LITERAL }],
      ["store_accessor", "settings", { keys: ["theme", "font"], prefix: "ui" }],
      ["serialize", "data", { class_name_or_coder: NON_LITERAL }],
      ["include", "Searchable", {}],
      ["include", "Post::Taggable", {}],
      ["has_secure_password", "password", {}],
      ["has_secure_password", "pin", { validations: false }],
    ]);
  });

  it("defaults only the name of has_secure_password", async () => {
    expect(
      await macros(`
        has_many **OPTIONS
        enum **OPTIONS
        has_secure_password validations: false
        store_accessor :settings, :a, *KEYS
        validates :title, inclusion: { in: ["a", *OTHERS] }
      `),
    ).toEqual([
      ["has_many", NON_LITERAL, { "**": NON_LITERAL }],
      ["enum", NON_LITERAL, { values: NON_LITERAL }],
      ["has_secure_password", "password", { validations: false }],
      ["store_accessor", "settings", { keys: NON_LITERAL }],
      ["validates", "title", { inclusion: { in: NON_LITERAL } }],
    ]);
  });

  it("reads each form of enum", async () => {
    expect(
      await macros(`
        enum :status, %w[ draft live ], default: :draft
        enum :level, { low: 0, high: 1 }, prefix: true
        enum :kind, page: 0, section: 1
        enum state: { on: 1 }, _suffix: true
      `),
    ).toEqual([
      ["enum", "status", { values: ["draft", "live"], default: "draft" }],
      ["enum", "level", { values: { low: 0, high: 1 }, prefix: true }],
      ["enum", "kind", { values: { page: 0, section: 1 } }],
      ["enum", "state", { values: { on: 1 }, suffix: true }],
    ]);
  });

  it("reads delegated_type with its types and options", async () => {
    expect(
      await macros(`
        delegated_type :entryable, types: %w[ Message Comment ], dependent: :destroy
        delegated_type :leafable, types: Leafable::TYPES
      `),
    ).toEqual([
      ["delegated_type", "entryable", { types: ["Message", "Comment"], dependent: "destroy" }],
      ["delegated_type", "leafable", { types: NON_LITERAL }],
    ]);
  });

  it("keeps the calls of an aasm block out of the model's macros", async () => {
    const found = await macros(`
      aasm do
        state :open
        after_all_transitions :a
        after_all_events :b
        event(:shut) { after_commit :c; transitions from: :open, to: :open }
      end
      aasm(:move) { state :up }
      aasm.states.each { before_save :each }
      after_commit :d
      with_options(if: :e) { before_save :f }
    `);
    expect(found).toEqual([
      ["aasm", "default", {}],
      ["aasm", "move", {}],
      ["before_save", "each", {}],
      ["after_commit", "d", {}],
      ["before_save", "f", { if: "e" }],
    ]);
  });

  it("counts the states and events of conditions, loops and machines with no literal name", async () => {
    const source = `
      aasm do
        state :a
        state :b if FLAG
        [1].each { state :c }
        if FLAG
          event(:go) { transitions from: :a, to: :b if FLAG }
        end
      end
      aasm(MACHINE) { state :walking }
    `;
    const dir = await mkdtemp(path.join(tmpdir(), "app-parity-models-"));
    try {
      await mkdir(path.join(dir, "app/models"), { recursive: true });
      await writeFile(path.join(dir, "app/models/post.rb"), `class Post\n${source}\nend`);
      const files = await extractRuby({ rubyRoot: dir, levels: resolveLevels() });
      const ruby = files["app/models/post.rb"];
      const names = (port: string) => {
        const { items, extra } = compareMacros(ruby.models!, tsMacros(port, "post.ts"));
        return [items.map((i) => `${i.name} ${i.status}`).sort(), extra];
      };
      const port = `class Post { static {
        this.aasm((aasm) => {
          aasm.state("a");
          if (FLAG) aasm.state("b");
          [1].forEach(() => aasm.state("c"));
          if (FLAG) aasm.event("go", () => {});
        });
        this.aasm(MACHINE, (aasm) => { aasm.state("walking"); });
      } }`;
      const all = ["event go", "state <non-literal>.walking", "state a", "state b", "state c"];
      expect(names(port)).toEqual([all.map((n) => `Post aasm ${n} matched`), []]);
      const [missing] = names(port.replace(/if \(FLAG\) aasm.state.*/, ""));
      expect(missing).toContain("Post aasm state b missing");
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it("merges the options of with_options, the call's own winning", async () => {
    expect(
      await macros(`
        with_options dependent: :destroy, length: { minimum: 5, maximum: 9 } do |o|
          o.has_many :comments
          o.has_many :likes, dependent: :nullify
          o.validates :title, length: { minimum: 2 }
          o.with_options(touch: true) { |inner| inner.has_one :cover; o.has_one :icon }
          has_many :plain
          other.has_many :skipped
        end
        with_options if: :draft? do
          validates :slug, presence: true
          self.validate :check
          with_options(on: :create) { enum :kind, { page: 0 } }
          validate -> { true }
        end
        with_options(OPTIONS) { _1.belongs_to :author }
        o.has_many :outside
      `),
    ).toEqual([
      ["has_many", "comments", { dependent: "destroy", length: { minimum: 5, maximum: 9 } }],
      ["has_many", "likes", { dependent: "nullify", length: { minimum: 5, maximum: 9 } }],
      ["validates", "title", { dependent: "destroy", length: { minimum: 2, maximum: 9 } }],
      [
        "has_one",
        "cover",
        { dependent: "destroy", length: { minimum: 5, maximum: 9 }, touch: true },
      ],
      ["has_one", "icon", { dependent: "destroy", length: { minimum: 5, maximum: 9 } }],
      ["has_many", "plain", {}],
      ["validates", "slug", { if: "draft?", presence: true }],
      ["validate", "check", { if: "draft?" }],
      ["enum", "kind", { values: { if: "draft?", on: "create", page: 0 } }],
      ["validate", NON_LITERAL, {}],
      ["belongs_to", "author", { "**": NON_LITERAL }],
    ]);
  });

  it("ignores the calls a method, a lambda or a callback block makes", async () => {
    expect(
      await macros(`
        before_save { validate; include Foo }
        scope :fresh, -> { scope(:x) }
        def self.build = has_many(:others)
        class << self
          delegate :find_by_slug, to: :all
        end
        form.validates :title
        self.validates :title, presence: true
      `),
    ).toEqual([
      ["before_save", NON_LITERAL, {}],
      ["scope", "fresh", {}],
      ["validates", "title", { presence: true }],
    ]);
  });

  it.runIf(existsSync(WRITEBOOK))("reads writebook's models", async () => {
    const files = await extractRuby({ rubyRoot: WRITEBOOK, levels: resolveLevels() });
    const row = (line: number, macro: string, name: string, options = {}) => ({
      macro,
      name,
      options,
      line,
    });
    expect(files["app/models/book.rb"].models).toEqual({
      Book: [
        row(2, "include", "Accessable"),
        { ...row(2, "include", "Sluggable"), joined: true },
        row(4, "has_many", "leaves", { dependent: "destroy" }),
        row(5, "has_one_attached", "cover", { dependent: "purge_later" }),
        row(7, "scope", "ordered"),
        row(8, "scope", "published"),
        row(10, "enum", "theme", { values: expect.any(Object), suffix: true, default: "blue" }),
      ],
    });
    const delegated = ["leaf", "edit"].flatMap((name) =>
      Object.values(files[`app/models/${name}.rb`].models!)
        .flat()
        .filter(({ macro }) => macro === "delegated_type"),
    );
    expect(delegated).toEqual([
      row(5, "delegated_type", "leafable", { types: NON_LITERAL, dependent: "destroy" }),
      row(3, "delegated_type", "leafable", { types: NON_LITERAL }),
    ]);
    expect(files["app/models/user/role.rb"].models).toEqual({
      "User::Role": [
        row(5, "enum", "role", { values: ["member", "administrator"], default: "member" }),
      ],
    });
    expect(files["app/models/leaf/editable.rb"].models!["Leaf::Editable"]).toEqual([
      row(7, "has_many", "edits", { dependent: "destroy" }),
      row(9, "after_update", "record_moved_to_trash", { if: "was_trashed?" }),
    ]);
    const all = Object.entries(files).filter(
      ([, { models }]) => Object.keys(models ?? {}).length > 0,
    );
    expect(all.every(([file]) => file.startsWith("app/models/"))).toBe(true);
    expect(all.flatMap(([, { models }]) => Object.values(models!).flat())).toHaveLength(65);
  });
});

const read = (source: string) =>
  tsMacros(source, "post.ts").map(({ macro, name, options }) => [macro, name, options]);

describe("the model macros of a port", () => {
  it("reads each macro's name and options", () => {
    expect(
      read(`export class Post extends ApplicationRecord {
        static {
          include(this, Searchable, Post.Taggable);
          this.hasMany("comments", (q) => q.order("id"), { dependent: "destroy", className: "Note" });
          this.hasMany("likes", null, { ...OPTIONS }, (ext) => {});
          this.hasOneAttached("cover", undefined, (a) => a.variant("x", {}));
          this.delegatedType("leafable", { types: TYPES, optional: undefined });
          this.enum("status", ["draft", "live"] as const, { default: "draft" });
          this.enum("level", { low: -1, high: 1 });
          this.validates("title", "body", { presence: true, length: { in: RANGE, minimum: 3 } });
          this.validatesWith(SlugValidator, { fields: ["slug"] });
          this.beforeSave(":generateSlug", { if: ":isDraft" });
          this.beforeCreate(function () { this.hasMany("never"); });
          this.storeAccessor("settings", "theme", "font", { prefix: "ui" });
          this.serialize("data", { coder: JSON });
          this.hasSecurePassword(undefined, { validations: false });
          this.hasSecurePassword();
          this.hasSecureToken();
          delegate.call(this.prototype, "host", "port", { to: "request" });
          this.scope("fresh", function () { return this.scope("never"); });
        }
      }`),
    ).toEqual([
      ["extends", "ApplicationRecord", {}],
      ["include", "Searchable", {}],
      ["include", "Post.Taggable", {}],
      ["hasMany", "comments", { scope: NON_LITERAL, dependent: "destroy", className: "Note" }],
      ["hasMany", "likes", { "**": NON_LITERAL }],
      ["hasOneAttached", "cover", {}],
      ["delegatedType", "leafable", { types: NON_LITERAL }],
      ["enum", "status", { values: ["draft", "live"], default: "draft" }],
      ["enum", "level", { values: { low: -1, high: 1 } }],
      ["validates", "title", { presence: true, length: { in: NON_LITERAL, minimum: 3 } }],
      ["validates", "body", { presence: true, length: { in: NON_LITERAL, minimum: 3 } }],
      ["validatesWith", "SlugValidator", { fields: ["slug"] }],
      ["beforeSave", "generateSlug", { if: ":isDraft" }],
      ["beforeCreate", NON_LITERAL, {}],
      ["storeAccessor", "settings", { keys: ["theme", "font"], prefix: "ui" }],
      ["serialize", "data", { coder: NON_LITERAL }],
      ["hasSecurePassword", "password", { validations: false }],
      ["hasSecurePassword", "password", {}],
      ["hasSecureToken", "token", {}],
      ["delegate", "host", { to: "request" }],
      ["delegate", "port", { to: "request" }],
      ["scope", "fresh", {}],
    ]);
  });

  it.runIf(hasRuby)("reads the class macros that name attributes", async () => {
    const rails = await macros(`
      has_secure_token :auth_token, length: 36
      attribute :score, :integer, default: 0
      normalizes :email, :login, with: ->(value) { value.strip }
      generates_token_for(:reset, expires_in: 900) { updated_at }
      encrypts :api_key, deterministic: true
      alias_attribute :head_line, :title
      attr_readonly :slug
      accepts_nested_attributes_for :comments, reject_if: :all_blank
    `);
    const port = read(`class Post { static {
      this.hasSecureToken("auth_token", { length: 36 });
      this.attribute("score", "integer", { default: 0 });
      this.normalizes("email", "login", { with: (value) => value.trim() });
      this.generatesTokenFor("reset", { expiresIn: 900 }, (post) => post.updated_at);
      this.encrypts("api_key", { deterministic: true });
      this.aliasAttribute("head_line", "title");
      this.attrReadonly("slug");
      this.acceptsNestedAttributesFor("comments", { rejectIf: "allBlank" });
    } }`);
    expect(port).toContainEqual(["attribute", "score", { castType: "integer", default: 0 }]);
    expect(port).toHaveLength(9);
    const camelized = (rails as [string, string, Record<string, unknown>][]).map(
      ([macro, name, given]) => [snakeToCamel(macro), name, camelizeKeys(untagged(given))],
    );
    const nested = camelized.find(([macro]) => macro === "acceptsNestedAttributesFor")!;
    expect(nested[2]).toEqual({ rejectIf: "all_blank" });
    nested[2] = { rejectIf: "allBlank" };
    expect(camelized).toEqual(port);
  });

  it("matches an include with the superclass or a flattened name", () => {
    const include = (name: string): RubyMacro => ({ macro: "include", name, options: {}, line: 1 });
    const compare = (names: string[], port: string, superclass: string | null = null) => {
      const owners = { Post: { class: true, abstract: false, superclass, line: 1 } };
      const macros = tsMacros(port, "post.ts");
      const { items, extra } = compareMacros({ Post: names.map(include) }, macros, { owners });
      return [...items.filter((i) => i.status !== "matched").map((i) => i.name), ...extra];
    };
    const callbacks = "ActiveModel::Validations::Callbacks";
    const port = "class Post extends Model { static { include(this, ValidationsCallbacks); } }";
    expect(compare(["ActiveModel::Model", callbacks], port)).toEqual([]);
    const both = "class Post { static { include(this, Callbacks, ValidationsCallbacks); } }";
    expect(compare([callbacks, "ActiveRecord::Callbacks"], both)).toEqual([]);
    const error = "class PostError extends Error {}";
    const entry = "class Entry { static { include(this, Callbacks); } }";
    expect(compare([callbacks], `${error} ${entry}`)).toEqual([]);
    expect(compare(["Other::Callbacks"], port)).toEqual([
      "Post include Other::Callbacks",
      "Post include ValidationsCallbacks",
    ]);
    expect(compare(["Auth::Model"], "class Post extends Model {}", "Model")).toEqual([
      "Post include Auth::Model",
    ]);
  });

  it("compares the macros of the class that has the owner's whole name", () => {
    const row: RubyMacro = { macro: "validates", name: "a", options: {}, line: 1 };
    const owner = { class: true, abstract: false, superclass: null, line: 1 };
    const owners = { "Box::A::Error": owner, "Box::B::Error": owner };
    const compare = (port: string) =>
      compareMacros({ "Box::A::Error": [], "Box::B::Error": [row] }, tsMacros(port, "box.ts"), {
        owners,
        declared: ["Error", "BoxBError"],
      }).items[0].status;
    expect(compare('class BoxBError { static { this.validates("a"); } }')).toBe("matched");
    expect(compare('class Error { static { this.validates("a"); } }')).toBe("missing");
  });

  it("knows the columns of a model's own table", () => {
    const columns =
      "posts.title old_tags.label admin_users.a users.b push_posts.c post_notes.d push_post_notes.e own_own_notes.f";
    const statements = columns.split(" ").map((row) => {
      const [table, column] = row.split(".");
      return { call: "create_table", args: [table], body: [{ call: "string", args: [column] }] };
    });
    const owner = (superclass: string | null, rest = {}) => {
      return { class: true, abstract: false, superclass, line: 1, ...rest };
    };
    const owners = {
      ApplicationRecord: owner("ActiveRecord::Base", { abstract: true }),
      "Blog::Post": owner("::ApplicationRecord"),
      Draft: owner("Blog::Post"),
      Legacy: owner("ApplicationRecord", { abstract: true, table: "old_tags" }),
      Tag: owner("Legacy"),
      "Admin::User": owner("ApplicationRecord"),
      "Push::Post": owner("ApplicationRecord"),
      "Blog::Post::Note": owner("ApplicationRecord"),
      "Push::Post::Note": owner("ApplicationRecord"),
      Own: owner("ApplicationRecord", { table: "owns" }),
      "Own::Note": owner("ApplicationRecord"),
      Computed: owner("ApplicationRecord", { table: "" }),
      "Computed::Post": owner("ApplicationRecord"),
      Base: owner("Tag"),
      Shelf: owner("Base"),
      "Shelf::Base": owner("ApplicationRecord"),
      Metadata: owner(null),
      Entry: owner("Struct.new(:a)"),
      Sluggable: owner(null, { class: false }),
    };
    const schema = { schemaVersion: "8.0", info: {}, statements };
    const prefix = { name: "table_name_prefix", singleton: true, line: 1 };
    const methods = ["Push", "Own"].map((name) => ({ ...prefix, owner: name }));
    const all = "id title label a b c d e f";
    const columnsOf = modelColumns(
      { "db/schema.rb": { methods, tests: [], owners, schema } },
      {
        acronyms: [],
        inflector: {
          singularize: (word) => word.replace(/s$/, ""),
          pluralize: (word) => `${word}s`,
        },
      },
    );
    const found = Object.keys(owners).map((name) => [...columnsOf(name)].join(" "));
    expect(found.join()).toBe(
      `${all},id title,id title,id label,id label,id b,id c,id d,id e,${all},id f,${all},${all},id label,id label,${all},,${all},${all}`,
    );
  });

  it("reads the included block of a Concern", () => {
    const block = `(null, function (this: typeof Base) { this.hasMany("tags"); });`;
    const port = `extend(Taggable, Concern).included${block} Rankable.included${block}
      Concern.appendFeatures.call(Model as object, Taggable as object);`;
    expect(tsMacros(port, "taggable.ts").map((m) => `${m.owner} ${m.macro} ${m.name}`)).toEqual([
      "Taggable hasMany tags",
      "Rankable hasMany tags",
      "Taggable include Model",
    ]);
  });

  it("reads static blocks, static initializers, included hooks and withOptions", () => {
    const found = tsMacros(
      `export const Sluggable = defineModule({
         [included](base: typeof Base): void { base.beforeSave(":generateSlug"); other.hasMany("no"); },
         save() { this.hasMany("no"); },
       });
       export class Post extends ApplicationRecord {
         static comments = this.hasMany("comments");
         static Draft = class extends Post { static { this.belongsTo("editor"); } };
         static build() { this.hasMany("no"); }
         static {
           withOptions(this, { dependent: "destroy" }, (o) => {
             o.hasMany("likes");
             o.hasMany("edits", { dependent: "nullify" });
             this.hasMany("plain");
           });
           withOptions(this, { on: "create" }, function () { this.validate(":check"); });
         }
       }
       include(Post, Sluggable);`,
      "post.ts",
    );
    expect(found.map(({ owner, macro, name, options }) => [owner, macro, name, options])).toEqual([
      ["Sluggable", "beforeSave", "generateSlug", {}],
      ["Post", "extends", "ApplicationRecord", {}],
      ["Post", "hasMany", "comments", {}],
      ["Draft", "extends", "Post", {}],
      ["Draft", "belongsTo", "editor", {}],
      ["Post", "hasMany", "likes", { dependent: "destroy" }],
      ["Post", "hasMany", "edits", { dependent: "nullify" }],
      ["Post", "hasMany", "plain", {}],
      ["Post", "validate", "check", { on: "create" }],
      ["Post", "include", "Sluggable", {}],
    ]);
  });

  it("reads a class's static included hook and an array of names", () => {
    const found = tsMacros(
      `export class Sluggable {
         static [included](base: Host): void { base.beforeSave(":x"); }
         included(base) { base.hasMany("no"); }
       }
       export class Taggable { static [included] = (base) => { base.hasMany("tags"); }; }
       export class Post { static {
         this.validatesEach(["a", "b"], (r, name, value) => {}, { allowBlank: true });
       } }`,
      "post.ts",
    );
    expect(found.map(({ owner, macro, name, options }) => [owner, macro, name, options])).toEqual([
      ["Sluggable", "beforeSave", "x", {}],
      ["Taggable", "hasMany", "tags", {}],
      ["Post", "validatesEach", "a", { allowBlank: true }],
      ["Post", "validatesEach", "b", { allowBlank: true }],
    ]);
  });

  it("folds the casing of code, but not of port keys or data", () => {
    const compare = (macro: string, name: string, options: object, port: string) => {
      const row = { macro, name, options: { ...options }, line: 1 };
      const found = tsMacros(
        `class Post { static { ${port.startsWith("delegate") ? "" : "this."}${port}; } }`,
        "post.ts",
      );
      const [item, ...keys] = compareMacros({ Post: [row] }, found).items;
      const open = keys.map((k) => `${k.name.slice(item.name.length + 1)}: ${k.detail}`);
      return open.join("; ") || (item.presenceOnly ?? item.status);
    };
    const through = { through: "blog_posts", dependent: "delete_all" };
    expect(
      compare(
        "has_many",
        "tag_links",
        through,
        `hasMany("tagLinks", { through: "blogPosts", dependent: "deleteAll" })`,
      ),
    ).toBe("matched");
    expect(
      compare("has_many", "x", { inverse_of: "post" }, `hasMany("x", { inverse_of: "post" })`),
    ).toBe('inverseOf: "post" → none; inverse_of: none → "post"');
    expect(
      compare(
        "has_many",
        "x",
        { foreign_key: "user_id" },
        `hasMany("x", { foreignKey: "userId" })`,
      ),
    ).toBe('foreignKey: "user_id" → "userId"');
    expect(
      compare(
        "validates",
        "x",
        { inclusion: { in: ["in_progress"] } },
        `validates("x", { inclusion: { in: ["inProgress"] } })`,
      ),
    ).toBe('inclusion.in[0]: "in_progress" → "inProgress"');
    expect(
      compare(
        "validates",
        "x",
        { comparison: { less_than: "ends_on" } },
        `validates("x", { comparison: { lessThan: ":endsOn" } })`,
      ),
    ).toBe("matched");
    expect(
      compare("enum", "status", { values: ["in_progress"] }, `enum("status", ["inProgress"])`),
    ).toBe("values.in_progress: 0 → none; values.inProgress: none → 0");
    expect(
      compare(
        "enum",
        "last_read",
        { values: ["in_progress"] },
        `enum("last_read", { in_progress: 0 })`,
      ),
    ).toBe("matched");
    expect(compare("enum", "last_read", { values: [] }, `enum("lastRead", [])`)).toBe("missing");
    expect(
      compare(
        "validates",
        "x",
        { a: [{ b: NON_LITERAL }] },
        `validates("x", { a: [{ b: () => 1 }] })`,
      ),
    ).toEqual(["a[0].b"]);
    const guards = { if: ["draft?", NON_LITERAL] };
    expect(
      compare("validate", "x", guards, `validate(":x", { if: [":isDraft", () => 1] })`),
    ).toEqual(["if[1]"]);
    expect(compare("validate", "x", guards, `validate(":x", { if: [":isOther", () => 1] })`)).toBe(
      'if[0]: "draft?" → ":isOther"',
    );
    expect(compare("validate", "x", guards, `validate(":x", { if: [() => 1] })`)).toBe(
      'if: ["draft?",…] → […]',
    );
    expect(compare("validate", "x", guards, `validate(":x", { if: [...GUARDS] })`)).toEqual(["if"]);
    const prefix = { to: "author", prefix: "book_author" };
    const delegate = `delegate.call(this, "x", { to: "author", prefix: "bookAuthor" })`;
    expect(compare("delegate", "x", prefix, delegate)).toBe("matched");
    expect(
      compare("enum", "x", { prefix: "in_x", values: [] }, `enum("x", [], { prefix: "inX" })`),
    ).toBe('prefix: "in_x" → "inX"');
  });

  it("reports missing, extra and mismatched macros, and what it compared by presence", () => {
    const row = (macro: string, name: string, options = {}): RubyMacro => ({
      macro,
      name,
      options,
      line: 1,
    });
    const port = tsMacros(
      `export class Post { static {
         this.hasMany("bookPages", { inverseOf: "blogPost" });
         this.hasMany("leaves");
         this.enum("status", { draft: 0, live: 1 }, { default: "draft" });
         this.afterUpdate(":recordTrash", { if: ":isWasTrashed", unless: () => true });
         this.validates("title", { length: { minimum: 3, in: [1, 5] } });
         this.beforeCreate(() => {});
         this.afterSave(":signOut", { if: ":isSavedChangeToPassword_digest" });
         this.belongsTo("author");
       } }`,
      "post.ts",
    );
    const { items, extra } = compareMacros(
      {
        "Blog::Post": [
          row("has_many", "book_pages", { inverse_of: "blog_post" }),
          row("has_many", "leaves", { dependent: "destroy" }),
          row("enum", "status", { values: ["draft", "live"], default: "draft" }),
          row("after_update", "record_trash", { if: "was_trashed?", unless: NON_LITERAL }),
          row("validates", "title", { length: { minimum: 2, in: NON_LITERAL } }),
          row("before_create", NON_LITERAL),
          row("after_save", "sign_out", { if: "saved_change_to_password_digest?" }),
          row("belongs_to", "editor"),
        ],
      },
      port,
    );
    expect(
      items.map(({ name, status, detail, presenceOnly }) => [name, status, detail, presenceOnly]),
    ).toEqual([
      ["Blog::Post has_many book_pages", "matched", undefined, undefined],
      ["Blog::Post has_many leaves", "matched", undefined, undefined],
      ["Blog::Post has_many leaves dependent", "mismatched", '"destroy" → none', undefined],
      ["Blog::Post enum status", "matched", undefined, undefined],
      ["Blog::Post after_update record_trash", "matched", undefined, ["unless"]],
      ["Blog::Post validates title", "matched", undefined, ["length.in"]],
      ["Blog::Post validates title length.minimum", "mismatched", "2 → 3", undefined],
      ["Blog::Post before_create { }", "matched", undefined, ["name"]],
      ["Blog::Post after_save sign_out", "matched", undefined, undefined],
      ["Blog::Post belongs_to editor", "missing", undefined, undefined],
    ]);
    expect(extra).toEqual(["Post belongsTo author"]);
  });

  it.runIf(hasRuby && existsSync(WRITEBOOK))("finds writebook's unported macros", async () => {
    const rubyFiles = await extractRuby({ rubyRoot: WRITEBOOK, levels: resolveLevels() });
    const inflections = await readInflections({ rubyRoot: WRITEBOOK });
    const results = await compareModels({ tsRoot: PORT }, rubyFiles, inflections);
    const open = results.flatMap((r) => r.items).filter((i) => i.status !== "matched");
    expect(open.map((i) => i.name)).toEqual([]);
    expect(results.flatMap((r) => r.extra)).toEqual([]);
  });
});
