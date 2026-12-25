import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractRuby } from "../lib/app-compare.js";

const WRITEBOOK = path.join(import.meta.dirname, "../../../vendor/writebook/v1.2.9");
const NON_LITERAL = "<non-literal>";

const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;

async function macros(source: string): Promise<unknown[]> {
  const dir = await mkdtemp(path.join(tmpdir(), "app-parity-models-"));
  try {
    await mkdir(path.join(dir, "app/models"), { recursive: true });
    await writeFile(
      path.join(dir, "app/models/post.rb"),
      `class Post < ApplicationRecord\n${source}\nend\n`,
    );
    const { models } = (await extractRuby(dir))["app/models/post.rb"];
    return models!.Post.map(({ macro, name, options }) => [macro, name, options]);
  } finally {
    await rm(dir, { recursive: true });
  }
}

describe.runIf(hasRuby)("the model macros of a Rails app", () => {
  it("records one row per name, with literal options", async () => {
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
      ["has_many", "comments", { scope: NON_LITERAL, dependent: "destroy", class_name: "Note" }],
      ["has_and_belongs_to_many", "tags", {}],
      ["validates", "title", { presence: true, length: { in: NON_LITERAL, minimum: 3 } }],
      ["validates", "body", { presence: true, length: { in: NON_LITERAL, minimum: 3 } }],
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
      `),
    ).toEqual([
      ["has_many", NON_LITERAL, { "**": NON_LITERAL }],
      ["enum", NON_LITERAL, { values: NON_LITERAL }],
      ["has_secure_password", "password", { validations: false }],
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
    const files = await extractRuby(WRITEBOOK);
    expect(files["app/models/book.rb"].models).toEqual({
      Book: [
        { macro: "include", name: "Accessable", options: {}, line: 2 },
        { macro: "include", name: "Sluggable", options: {}, line: 2 },
        { macro: "has_many", name: "leaves", options: { dependent: "destroy" }, line: 4 },
        {
          macro: "has_one_attached",
          name: "cover",
          options: { dependent: "purge_later" },
          line: 5,
        },
        { macro: "scope", name: "ordered", options: {}, line: 7 },
        { macro: "scope", name: "published", options: {}, line: 8 },
        {
          macro: "enum",
          name: "theme",
          options: { values: NON_LITERAL, suffix: true, default: "blue" },
          line: 10,
        },
      ],
    });
    expect(files["app/models/user/role.rb"].models).toEqual({
      "User::Role": [
        {
          macro: "enum",
          name: "role",
          options: { values: ["member", "administrator"], default: "member" },
          line: 5,
        },
      ],
    });
    expect(files["app/models/leaf/editable.rb"].models!["Leaf::Editable"]).toEqual([
      { macro: "has_many", name: "edits", options: { dependent: "destroy" }, line: 7 },
      {
        macro: "after_update",
        name: "record_moved_to_trash",
        options: { if: "was_trashed?" },
        line: 9,
      },
    ]);
    const all = Object.entries(files).filter(([, { models }]) => Object.keys(models!).length > 0);
    expect(all.every(([file]) => file.startsWith("app/models/"))).toBe(true);
    expect(all.flatMap(([, { models }]) => Object.values(models!).flat())).toHaveLength(61);
  });
});
