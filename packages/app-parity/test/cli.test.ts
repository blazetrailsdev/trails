import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { pluralize } from "@blazetrails/activesupport";
import { env, setEnv } from "@blazetrails/ruby-compat";
import { compareApp, extractRuby, main, type FileResult } from "../lib/app-compare.js";
import { ExtractCache, cacheFile } from "../lib/extract-cache.js";
import { appInflector } from "../lib/inflections.js";
import { resolveLevels } from "../lib/levels.js";
import type { FloorsConfig, LevelsConfig, ResolvedLevels } from "../lib/levels.js";
import { UNINFLECTED, compareSchema } from "../lib/schema.js";
import {
  RAILS_MANIFEST,
  findConfigFile,
  loadApp,
  resolveApp,
  type App,
} from "../lib/load-config.js";
import { plan, portOrder, readPlan } from "../lib/plan.js";
import { Resolver, type LevelUses, type RailsManifest } from "../lib/readiness.js";
import { buildReport, type LevelReport, type Report } from "../lib/report.js";
import { loadActiveSupport } from "../lib/optional-peers.js";
import { raiseFloors } from "../lib/write-floors.js";

const PACKAGE = path.join(import.meta.dirname, "..");
const PORT = path.join(import.meta.dirname, "fixtures/port");
const app = async () => ({ ...(await loadApp(`${PORT}/parity.config.ts`)), manifest: undefined });

const WRITEBOOK = await loadApp(
  path.join(import.meta.dirname, "../../../examples/electron-writebook/parity.config.ts"),
);

const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;

function captured(): string[] {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
  return lines;
}

async function write(dir: string, files: Record<string, string>): Promise<void> {
  for (const [file, source] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), source);
  }
}

async function withApp(
  files: Record<string, string>,
  config: LevelsConfig,
  body: (app: App, dir: string) => Promise<void>,
): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), "app-parity-"));
  const levels = resolveLevels(config);
  try {
    await write(dir, files);
    await body({ name: "app", rubyRoot: `${dir}/rails`, tsRoot: `${dir}/port`, levels }, dir);
  } finally {
    await rm(dir, { recursive: true });
  }
}

const methodOf = (name: string) =>
  name[0] === "-" ? [name.slice(1), ["r.rb:1", "unported"]] : [name, ["r.rb:1", "ported"]];
const methods = (names: string) => Object.fromEntries(names.split(" ").map(methodOf));
const entity = (instance: string, more = {}) => ({
  ...{ includes: [], extends: [], included: {}, class: {}, instance: methods(instance), ...more },
});

const ENTITIES = {
  "ActiveRecord::Base": entity("", { extends: ["Querying", "Associations::ClassMethods"] }),
  "ActiveRecord::Querying": entity("where first find_by"),
  "ActiveRecord::Associations::ClassMethods": entity(
    "belongs_to has_many enum delegate has_one_attached has_many_attached has_rich_text",
  ),
  Enumerable: entity("index_by"),
  "ActiveRecord::QueryMethods": entity("where"),
  "ActiveRecord::Relation": entity("where find_by -load_async"),
  "ActiveRecord::Associations::CollectionProxy": entity("-reset_scope", { superclass: "Relation" }),
  "ActiveSupport::Cache::Store": entity("-write_multi"),
  "ActiveSupport::CurrentAttributes": entity(""),
  "ActionController::Base": entity("params", { includes: ["ActionDispatch::Routing::UrlFor"] }),
  "ActionDispatch::Routing::UrlFor": entity("route_for"),
  Rails: entity("", { class: methods("cache logger env root") }),
  "ActiveStorage::Attached::One": entity("-attach"),
  "ActiveStorage::Attached::Many": entity("-attach"),
  "ActiveStorage::Attachment": entity("-purge", { superclass: "ActiveRecord::Base" }),
  "ActiveStorage::Blob": entity("-download -filename", { superclass: "ActiveRecord::Base" }),
  "ActionText::RichText": entity("-to_plain_text", { superclass: "ActiveRecord::Base" }),
  "ActionText::EncryptedRichText": entity("", { superclass: "RichText" }),
};

async function withManifest(files: Record<string, string>, body: (app: App) => Promise<unknown>) {
  const manifest = JSON.stringify({ version: "v1", entities: ENTITIES });
  await withApp({ "rails.json": manifest, ...files }, {}, async (app, dir) => {
    await body({ ...app, manifest: `${dir}/rails.json` });
  });
}

async function readinessOf(files: Record<string, string>): Promise<Record<string, LevelUses>> {
  const lines = captured();
  await withManifest(files, (app) => main(app, ["--readiness", "--json"]));
  return (JSON.parse(lines[0]) as Report).readiness!.levels;
}

const model = (name: string, body = "") => `class ${name} < ActiveRecord::Base; ${body}; end`;
const named = (level: LevelUses, kind: "unported" | "unresolved" | "undefined") =>
  level[kind].map(({ name, count }) => `${name}: ${count}`).sort();

afterEach(() => {
  vi.restoreAllMocks();
});

describe("trails-parity", () => {
  it("finds the nearest config and resolves its roots against it", async () => {
    const file = await findConfigFile(path.join(PORT, "app/models"));
    expect(file).toBe(path.join(PORT, "parity.config.ts"));
    expect(await loadApp(file)).toEqual({
      name: "port",
      rubyRoot: path.join(PORT, "../rails"),
      tsRoot: PORT,
      levels: resolveLevels(),
      configFile: file,
      manifest: RAILS_MANIFEST,
    });
  });

  it.runIf(hasRuby)("prints a line per level and the items missing", async () => {
    const lines = captured();
    expect(await main(await app(), ["--missing"])).toBe(0);
    const empty = (level: string) => `port ${level}: 0/0 (n/a), 0/0 files ported, 0 excluded`;
    expect(lines).toEqual([
      "port surfaces:",
      "  api: 3/4 (75.0%), 0 excluded",
      "  tests: 2/3 (66.7%), 0 excluded",
      "  models: 1/1 (100.0%), 0 excluded",
      "  schema: 0/0 (n/a), 0 excluded",
      empty("schema"),
      "port models: 4/5 (80.0%), 1/1 files ported, 0 excluded",
      "  app/models/book.rb → app/models/book.ts: 3/4",
      "      - Book#cover_url (app/models/book.rb:10)",
      ...["controllers", "routes", "views", "jobs", "gems", "config"].map(empty),
      "port tests: 2/3 (66.7%), 1/1 files ported, 1 of the rest skipped, 0 excluded",
      "  models: 2/3 (66.7%), 0 excluded",
      "  test/models/book_test.rb → test/models/book.test.ts: 2/3",
      "      - has a cover (test/models/book_test.rb:5) [skipped]",
      empty("other"),
      "port overall: 6/8 (75.0%), 0 excluded, strict 75.0%",
    ]);
  });

  it.runIf(hasRuby)("prints one level with each excluded item and its reason", async () => {
    const lines = captured();
    const exclude = [{ path: "app/models/**", item: "Book#cover_url", reason: "no covers" }];
    const levels = resolveLevels({ models: { exclude }, tests: { disabled: { reason: "later" } } });
    await main({ ...(await app()), levels }, ["--level", "models"]);
    expect(lines.splice(0)).toEqual([
      "port models: 4/4 (100.0%), 1/1 files ported, 1 excluded",
      "  app/models/book.rb → app/models/book.ts: 3/3, 1 excluded",
      "      - Book#cover_url (app/models/book.rb:10) [excluded: no covers]",
      "  app/models/book.rb → app/models/book.ts: 1/1 macros",
    ]);
    await main({ ...(await app()), levels }, []);
    expect(lines).toContain("port tests: disabled (later), 3 excluded");
    expect(lines.splice(0).at(-1)).toBe("port overall: 4/4 (100.0%), 4 excluded, strict 50.0%");
    await main({ ...(await app()), levels }, ["--json"]);
    expect(JSON.parse(lines[0])).toMatchObject({
      schemaVersion: 1,
      name: "port",
      levels: {
        models: { matched: 4, total: 4, excluded: 1, score: 100, strict: 80 },
        tests: { disabled: "later", matched: 0, total: 0, excluded: 3, score: null, strict: 0 },
      },
      overall: { matched: 4, total: 4, excluded: 4, score: 100, strict: 50 },
    });
  });

  it.runIf(hasRuby)("runs only the surfaces it is given", async () => {
    const lines = captured();
    await main(await app(), ["tests", "--json"]);
    const report = JSON.parse(lines[0]) as Report;
    expect(Object.keys(report.surfaces)).toEqual(["tests"]);
    expect(Object.keys(report.levels)).toEqual(["tests"]);
    await expect(main(await app(), ["tests", "--level", "models"])).rejects.toThrow(
      "the models level is not in the surfaces run",
    );
    await expect(main(await app(), ["routes"])).rejects.toThrow("unknown surface routes");
    await expect(main(await app(), ["--level"])).rejects.toThrow("unknown level ; known: schema");
  });

  it.runIf(hasRuby)(
    "compares the macros of app/models unless surfaces leaves models out",
    async () => {
      const lines = captured();
      const files = {
        "rails/app/models/post.rb":
          "class Post < ApplicationRecord\n  has_many :likes, if: -> { x }\n  has_one :cover, dependent: :destroy\nend\n",
        "port/app/models/post.ts":
          'export class Post { static { this.hasMany("likes", { if: () => 1 }); this.hasOne("cover"); this.scope("a", f); } }\n',
      };
      await withApp(files, {}, async (app) => {
        await main(app, ["--level", "models"]);
        expect(lines.splice(0)).toEqual([
          "app models: 2/3 (66.7%), 1/1 files ported, 0 excluded",
          "  app/models/post.rb → app/models/post.ts: 2/3 (macros 2/2, options 0/1)",
          "      ~ Post has_many likes (app/models/post.rb:2) [by presence only: if]",
          '      - Post has_one cover dependent (app/models/post.rb:3) ["destroy" → none]',
          "  app/models/post.ts: 1 item(s) with no Rails counterpart",
          "      + Post scope a",
        ]);
        await main(app, ["models", "--missing"]);
        expect(lines.splice(0).join("\n")).not.toContain("~");
        await main({ ...app, surfaces: ["api", "tests"] }, []);
        expect(lines).toContain("app models: 1/1 (100.0%), 1/1 files ported, 0 excluded");
      });
    },
  );

  it.runIf(hasRuby)(
    "counts the macros levels.models.macros names, by the keys it lists",
    async () => {
      const lines = captured();
      const files = {
        "rails/app/models/item.rb":
          "class Item\n  acts_as_list scope: :shelf_id, add_new_at: :top, column: 1\n  acts_as_taggable_on :skill_tags, :tools\n  acts_as_paranoid\nend\n",
        "port/app/models/item.ts":
          'class Item { static { this.actsAsList({ scope: ":shelfId", addNewAt: "bottom", column: 2 }); this.actsAsTaggableOn("skillTags"); } }',
      };
      const macros = {
        acts_as_list: ["scope", "add_new_at"],
        acts_as_taggable_on: [],
        acts_as_paranoid: [],
      };
      await withApp(files, { models: { macros } }, async (app) => {
        await main(app, ["--level", "models"]);
        expect(lines.slice(1)).toEqual([
          "  app/models/item.rb → app/models/item.ts: 2/5 (macros 2/4, options 0/1)",
          '      - Item acts_as_list addNewAt (app/models/item.rb:2) ["top" → "bottom"]',
          "      - Item acts_as_taggable_on tools (app/models/item.rb:3)",
          "      - Item acts_as_paranoid (app/models/item.rb:4)",
        ]);
        const [bare] = Object.values(await extractRuby({ ...app, levels: resolveLevels() }));
        expect(bare.models).toEqual({ Item: [] });
      });
    },
  );

  it.runIf(hasRuby)("reads the files a level's configured paths name", async () => {
    const lines = captured();
    const files = {
      "rails/packs/shop/app/models/cart.rb":
        "class Cart\n  has_many :items\n  def total; end\nend\n",
      "port/packs/shop/app/models/cart.ts":
        'export class Cart { static { this.hasMany("items"); } total() {} }',
      "rails/packs/shop/spec/cart_test.rb":
        'class CartTest\n  test "adds" do\n  end\n  def test_removes; end\nend\n',
      "port/packs/shop/spec/cart.test.ts": 'it("adds", () => {});',
      "rails/engines/a/lib/a.rb": "class A\n  def a; end\nend\n",
      "rails/db/seeds.rb": "def seed; end\n",
      "rails/lib/b.rb": "class B\n  def b; end\nend\n",
    };
    const config: LevelsConfig = {
      models: { paths: ["app/models/**", "packs/*/app/models/**"] },
      tests: { paths: ["packs/*/spec/**"] },
    };
    await withApp(files, config, async (app) => {
      expect(Object.keys(await extractRuby({ ...app, levels: resolveLevels() }))).toEqual([
        "lib/b.rb",
      ]);
      await main(app, []);
      expect(lines.filter((l) => !l.includes(" 0/0 "))).toEqual([
        "app surfaces:",
        "  api: 1/2 (50.0%), 0 excluded",
        "  tests: 1/2 (50.0%), 0 excluded",
        "  models: 1/1 (100.0%), 0 excluded",
        "app models: 2/2 (100.0%), 1/1 files ported, 0 excluded",
        "  path app/models/** matches no file of the Rails app",
        "app tests: 1/2 (50.0%), 1/1 files ported, 0 excluded",
        "  other: 1/2 (50.0%), 0 excluded",
        "app other: 0/1 (0.0%), 0/1 files ported, 0 excluded",
        "app overall: 3/5 (60.0%), 0 excluded, strict 60.0%",
        "app unread files: 2 (db 1, engines/a/lib 1)",
      ]);
    });
  });

  it.runIf(hasRuby)("compares the settings and initializers of config/", async () => {
    const lines = captured();
    const entities = {
      "Rails::Application::Configuration": {
        ...{ includes: [], extends: [], class: {}, included: {} },
        instance: { "force_ssl=": ["c.rb:7", "unported"], "time_zone=": ["c.rb:8", "ported"] },
      },
    };
    const files = {
      "rails.json": JSON.stringify({ version: "v1", entities }),
      "rails/config/application.rb": `module Shop
  class Application < Rails::Application
    config.load_defaults 8.1
    config.time_zone = "UTC"
    config.force_ssl = true
    config.active_job.queue_adapter = :solid_queue
    config.cache_store = :redis_cache_store, { url: ENV["URL"] }
    config.autoload_paths << "x"
    config.host_authorization = { exclude: ->(request) { true } }
    config.assets.version = "1.0"
    self.config.eager_load = true
    config.action_dispatch.default_headers["X-Frame-Options"] = "DENY"
    def x = config.ignored = 1
  end
end
`,
      "port/config/application.ts": `export class Application extends Trails.Application { static {
  this.config.activeJob.queueAdapter = "async";
  this.config.cacheStore = [":redis_cache_store", { url: process.env.URL }];
  this.config.autoloadPaths.push("x");
  this.config.hostAuthorization = { exclude: () => true };
  this.config.encoding = "utf-8";
  this.config.eagerLoad = true;
  this.config.actionDispatch.defaultHeaders["X-Frame-Options"] = "DENY";
} call() { this.config.timeZone = "UTC"; } }`,
      "rails/config/initializers/mail_setup.rb": `config = Rails.application.config
config.log_tags = [ :request_id ]
config.log_level ||= :info
Devise.setup { |config| config.mailer_sender = "a" }
Rails.application.configure { |app| app.config.hosts = nil }
config.x.limits["a"] ||= 1
`,
      "port/config/initializers/mail-setup.ts": `const config = Trails.application.config as unknown as { logTags: string[] };
config.logTags = [":requestId"];
config.setLogLevel(level);
Devise.setup((config) => { config.mailerSender = "a"; });
Trails.application.configure((app) => { app.config.hosts = null; });
config.x.limits["a"] ??= 1;`,
      "rails/config/initializers/assets.rb": "# none\n",
      "rails/config/puma.rb": "config.port = 1\n",
    };
    const reason = "Vite serves the assets";
    const exclude = [
      { setting: "assets.version", reason },
      { setting: "nothing", reason },
    ];
    await withApp(files, { config: { exclude } }, async (app, dir) => {
      await main({ ...app, manifest: `${dir}/rails.json` }, ["--level", "config"]);
      expect(lines).toEqual([
        "app config: 10/14 (71.4%), 2/3 files ported, 1 of the rest blocked, 1 excluded",
        "  exclusion nothing matches no item of this level",
        "  config/application.rb → config/application.ts: 5/8, 1 excluded",
        '      - config.time_zone = "UTC" (config/application.rb:4)',
        "      - config.force_ssl = true (config/application.rb:5) [blocked: trails has no port of Rails::Application::Configuration#force_ssl= (c.rb:7)]",
        '      - config.active_job.queue_adapter = "solid_queue" (config/application.rb:6) [value: "solid_queue" → "async"]',
        '      ~ config.cache_store = ["redis_cache_store",{"url":…}] (config/application.rb:7) [by presence only: value[1].url]',
        "      ~ config.autoload_paths = … (config/application.rb:8) [by presence only: value]",
        '      ~ config.host_authorization = {"exclude":…} (config/application.rb:9) [by presence only: value.exclude]',
        `      - config.assets.version = "1.0" (config/application.rb:10) [excluded: ${reason}]`,
        "      ~ config.action_dispatch.default_headers = … (config/application.rb:12) [by presence only: value]",
        "  config/application.ts: 1 item(s) with no Rails counterpart",
        '      + config.encoding = "utf-8"',
        "  config/initializers/assets.rb → (no TS file): 0/1",
        "      - assets.rb (config/initializers/assets.rb:1)",
        "  config/initializers/mail_setup.rb → config/initializers/mail-setup.ts: 5/5 (initializers 1/1, settings 4/4)",
        "      ~ config.log_level = … (config/initializers/mail_setup.rb:3) [by presence only: value]",
        "      ~ config.x.limits = … (config/initializers/mail_setup.rb:6) [by presence only: value]",
      ]);
    });
  });

  it.runIf(hasRuby)("compares each database's schema and migrations", async () => {
    const lines = captured();
    const rails = "ActiveRecord::Schema[8.1].define(version: 1) do\nend\n";
    const port = 'export default Schema("8.1").define({ version: 1 }, async (s) => {});\n';
    const files = {
      "rails/db/schema.rb": rails,
      "rails/db/stats_schema.rb": rails,
      "rails/db/hub_schema.rb": rails,
      "rails/db/json_schema.rb": "JSON\n",
      "port/db/schema.ts": port,
      "port/db/statsSync_schema.ts": port,
      "port/db/cache_schema.ts": port,
      "rails/db/migrate/20240101000000_create_books.rb": "",
      "rails/db/migrate/20240102000000_add_pages_schema.rb": "",
      "rails/db/stats_migrate/001_create_runs.solid_stats.rb": "",
      "port/db/migrate/20240101000000_create_books.ts": "",
      "port/db/migrate/20240103000000_create_covers.ts": "",
      "port/db/stats-sync-migrate/1_create_runs.solid-stats.ts": "",
    };
    const databases = { primary: "schema", stats: "statsSync" };
    await withApp(files, { schema: { databases } }, async (app) => {
      await main(app, ["--level", "schema"]);
      expect(lines.splice(0)).toEqual([
        "app schema: 4/7 (57.1%), 4/7 files ported, 0 excluded",
        "  db/hub_schema.rb → (no TS file): 0/1",
        "      - version (db/hub_schema.rb:1)",
        "  db/json_schema.rb → (no TS file): 0/1",
        "      - ActiveRecord::Schema.define (db/json_schema.rb:1)",
        "  db/schema.rb → db/schema.ts: 1/1",
        "  db/schema.ts: 2 item(s) with no Rails counterpart",
        "      + db/cache_schema.ts",
        "      + db/migrate/20240103000000_create_covers.ts",
        "  db/stats_schema.rb → db/statsSync_schema.ts: 1/1",
        "  migrations: 2/3",
        "  db/migrate/20240101000000_create_books.rb → db/migrate/20240101000000_create_books.ts: 1/1",
        "  db/migrate/20240102000000_add_pages_schema.rb → (no TS file): 0/1",
        "      - 20240102000000_add_pages_schema.rb (db/migrate/20240102000000_add_pages_schema.rb:1)",
        "  db/stats_migrate/001_create_runs.solid_stats.rb → db/stats-sync-migrate/1_create_runs.solid-stats.ts: 1/1",
      ]);
      const levels = resolveLevels({ schema: { databases, migrations: false } });
      await main({ ...app, levels }, ["--level", "schema"]);
      expect(lines.splice(0)[0]).toBe("app schema: 2/4 (50.0%), 2/4 files ported, 0 excluded");
      const paths = ["db/*schema.rb", "db/*migrate/**"];
      const primary = resolveLevels({ schema: { databases: { primary: "main" }, paths } });
      const read = Object.keys(await extractRuby({ ...app, levels: primary }));
      expect(read.filter((f) => f.includes("migrate/"))).toEqual([]);
      await main({ ...app, levels: primary }, ["--level", "schema"]);
      expect(lines).toContain("  db/schema.rb → (no TS file): 0/1");
      expect(lines).toContain("  migrations: 1/3");
      expect(lines).toContain("      + db/migrate/20240103000000_create_covers.ts");
    });
  });

  const RAILS_DUMP = "ActiveRecord::Schema[8.1].define(version: 1) do\nend\n";
  const PORT_DUMP = 'export default Schema("8.1").define({ version: 1 }, async (s) => {});\n';

  it.runIf(hasRuby)("reads the databases of config/database.yml", async () => {
    const lines = captured();
    const files = {
      "rails/config/database.yml": `default: &default
  url: <%= ENV.fetch("URL") {
    "postgres://localhost" } %>
  migrations_paths: db/unused
shared:
  analytics:
    schema_dump: analytics.rb
development:
  main:
    adapter: sqlite3
production:
  primary:
    <<: *default
    migrations_paths: [ ./db/migrate/, lib/shop/migrations ]
  analytics:
    <<: *default
    migrations_paths: db/analytics
  cache:
    migrations_paths: db/cache_migrate
    schema_dump: false
  reader:
    migrations_paths: db/reader_migrate
    replica: true
  hidden:
    migrations_paths: db/reader_migrate
    database_tasks: false
`,
      "rails/db/schema.rb": RAILS_DUMP,
      "rails/db/analytics.rb": RAILS_DUMP,
      "rails/db/analytics_schema.rb": RAILS_DUMP,
      "rails/db/cache_schema.rb": RAILS_DUMP,
      "rails/db/migrate/1_create_books.rb": "",
      "rails/lib/shop/migrations/2_create_shops.rb": "class CreateShops; def up; end; end",
      "rails/db/analytics/1_create_events.rb": "",
      "rails/db/analytics/2_create_visits.rb": "",
      "rails/db/cache_migrate/1_create_entries.rb": "",
      "rails/db/reader_migrate/1_create_reads.rb": "",
      "rails/db/unused/1_create_nothing.rb": "",
      "port/db/schema.ts": PORT_DUMP,
      "port/db/analytics.ts": PORT_DUMP,
      "port/db/migrate/1_create_books.ts": "",
      "port/lib/shop/migrations/2_create_shops.ts": "",
      "port/db/analytics-migrate/1_create_events.ts": "",
      "port/db/analytics/2_create_visits.ts": "",
    };
    await withApp(files, {}, async (app) => {
      await main(app, ["--level", "schema"]);
      expect(lines.splice(0)).toEqual([
        "app schema: 6/7 (85.7%), 6/7 files ported, 0 excluded",
        "  db/analytics.rb → db/analytics.ts: 1/1",
        "  db/schema.rb → db/schema.ts: 1/1",
        "  migrations: 4/5",
        "  db/analytics/1_create_events.rb → db/analytics-migrate/1_create_events.ts: 1/1",
        "  db/analytics/2_create_visits.rb → db/analytics/2_create_visits.ts: 1/1",
        "  db/cache_migrate/1_create_entries.rb → (no TS file): 0/1",
        "      - 1_create_entries.rb (db/cache_migrate/1_create_entries.rb:1)",
        "  db/migrate/1_create_books.rb → db/migrate/1_create_books.ts: 1/1",
        "  lib/shop/migrations/2_create_shops.rb → lib/shop/migrations/2_create_shops.ts: 1/1",
      ]);
      await main(app, ["--level", "other"]);
      expect(lines.splice(0)[0]).toBe("app other: 0/0 (n/a), 0/0 files ported, 0 excluded");
      const paths = ["db/reader_migrate/**"];
      await main({ ...app, levels: resolveLevels({ schema: { paths } }) }, ["--level", "schema"]);
      expect(lines).toContain("  migrations: 4/6");
    });
  });

  it.runIf(hasRuby)("reports what ERB decides in config/database.yml", async () => {
    const lines = captured();
    const yml = "rails/config/database.yml";
    const files = {
      [yml]: `production:
  primary:
    adapter: sqlite3
  hub:
    migrations_paths: <%= ENV["HUB"] %>
<% if ENV["DUMP"] %>
    schema_dump: false
<% end %>
<% if ENV["QUEUE"] %>
  queue:
    adapter: sqlite3
<% end %>
  <%= ENV["NAME"] %>:
    adapter: sqlite3
staging:
  primary:
    schema_dump: <%= dump %>
`,
      "rails/db/schema.rb": RAILS_DUMP,
      "rails/db/hub_schema.rb": RAILS_DUMP,
      "rails/db/hub_migrate/1_create_hubs.rb": "",
      "rails/db/queue_schema.rb": RAILS_DUMP,
      "port/db/schema.ts": PORT_DUMP,
    };
    await withApp(files, {}, async (app, dir) => {
      await main(app, ["--level", "schema"]);
      const hub = "ERB decides migrations_paths of hub (config/database.yml:5)";
      const dump = "ERB decides schema_dump of hub (config/database.yml:7)";
      const queue = "ERB decides whether there is a database queue (config/database.yml:10)";
      const name = "ERB decides the name of a database (config/database.yml:13)";
      expect(lines.splice(0)).toEqual([
        `app schema: 1/1 (100.0%), 1/1 files ported, 0 excluded, ${hub}, ${dump}, ${queue}, ${name}`,
        "  db/schema.rb → db/schema.ts: 1/1",
      ]);
      await write(dir, { "rails/config/environments/staging.rb": "", [yml]: `${files[yml]} - x` });
      await main(app, ["--level", "schema"]);
      expect(lines[0]).toMatch(
        /^app schema: 1\/4 .*, config\/database.yml cannot be read: .* at line \d+ column \d+$/,
      );
      await write(dir, { [yml]: "production:\n  hub:\n    database_tasks: no\n" });
      expect(await compareSchema(app, await extractRuby(app))).toMatchObject([
        { extra: ["db/schema.ts"], items: [] },
      ]);
      await write(dir, { [yml]: "<%= YAML.dump(databases) %>\n" });
      expect((await extractRuby(app))["config/database.yml"].databases).toEqual({
        configs: null,
        problems: ["config/database.yml names no environment, so databases are read by file name"],
      });
      await write(dir, files);
      expect((await extractRuby(app))["config/database.yml"].databases!.problems.at(-1)).toBe(
        "ERB decides schema_dump of primary (config/database.yml:17)",
      );
    });
  });

  it("lists the port's migrations when the Rails app has no schema", async () => {
    const files = { "port/db/migrate/1_create_books.ts": "", "port/db/schema.ts": "" };
    await withApp(files, {}, async (app) => {
      const extra = ["db/schema.ts", "db/migrate/1_create_books.ts"];
      expect(await compareSchema(app, {})).toMatchObject([{ rubyFile: "db/schema.rb", extra }]);
    });
  });

  it.runIf(hasRuby)("folds a validated name unless it is a column of db/schema.rb", async () => {
    const lines = captured();
    const files = {
      "rails/db/schema.rb":
        'ActiveRecord::Schema[8.1].define do\n  create_table "posts" do |t|\n    t.string "first_name"\n  end\n  create_table "line_items"\n  create_table "public.tax_rates"\nend\n',
      "rails/app/models/post.rb":
        "class Post < ActiveRecord::Base\n  validates :first_name, :terms_of_service, :line_items, :tax_rates\nend\n",
      "port/app/models/post.ts":
        'class Post { static { this.validates("firstName", "termsOfService", "lineItems", "taxRates"); } }\n',
    };
    await withApp(files, {}, (app) => main(app, ["models", "--missing"]).then(() => {}));
    expect(lines.filter((l) => /^ {6}/.test(l))).toEqual([
      "      - Post validates first_name (app/models/post.rb:2)",
      "      + Post validates firstName",
    ]);
  });

  it("reports the gems when deps is named", async () => {
    const lines = captured();
    await main(await app(), ["deps", "--missing"]);
    expect(lines.splice(0)).toEqual([
      "port surfaces:",
      "  deps: 3/5 (60.0%), 0 excluded",
      "port gems: 3/5 direct gems (60.0%), 1 ported, 1 framework, 1 not-needed, 2 no port, 1 drifted, 0 excluded",
      "  no port: billing 0.1.0",
      expect.stringMatching(/^ {2}ported: nokogiri 1\.18\.2, @blazetrails\/nokogiri, drift: /),
      "  not-needed: puma 7.2.2, @blazetrails/rackup, web server",
      expect.stringMatching(/^ {2}framework: rails /),
      "  no port: widget 0.2.0",
      expect.stringMatching(/^ {2}not-needed: nio4r .*, transitive$/),
      expect.stringMatching(/^ {2}ported: racc .*, transitive$/),
      "  no port: widget-core 0.1.0, transitive",
      "  upgrade in the Rails app before the port:",
      expect.stringMatching(/^ {6}nokogiri 1\.18\.2, trails ports 1\.\d+/),
    ]);
    await main(await app(), ["deps", "--json"]);
    const report = JSON.parse(lines.splice(0)[0]) as Report;
    expect(Object.keys(report.levels)).toEqual(["gems"]);
    expect(report.deps).toHaveLength(8);
    const exclude = [{ path: "Gemfile.lock", item: "billing", reason: "internal" }];
    await main({ ...(await app()), levels: resolveLevels({ gems: { exclude } }) }, ["deps"]);
    expect(lines.splice(0).slice(1, 3)).toEqual([
      "  deps: 3/4 (75.0%), 1 excluded",
      expect.stringMatching(/^port gems: 3\/4 .* 1 no port, 1 drifted, 1 excluded$/),
    ]);
    const levels = resolveLevels({ gems: { disabled: { reason: "later" } } });
    await main({ ...(await app()), levels }, ["deps"]);
    expect(lines).toEqual(["port surfaces:", "port gems: disabled (later), 0 excluded"]);
  });

  it.runIf(hasRuby)("reports the gems by default only when the config lists deps", async () => {
    const lines = captured();
    const surfaces = ["api", "tests", "deps"] as const;
    await main({ ...(await app()), surfaces }, []);
    expect(lines.splice(0)).toContainEqual(expect.stringContaining("port gems: 3/5"));
    await main({ ...(await app()), surfaces }, ["--level", "models"]);
    expect(lines.filter((l) => l.startsWith("port "))).toHaveLength(1);
  });

  it.runIf(hasRuby)("fails when two levels claim a file that has no items", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "app-parity-"));
    try {
      await mkdir(path.join(dir, "app/models"), { recursive: true });
      await writeFile(path.join(dir, "app/models/empty.rb"), "class Empty\nend\n");
      const levels = resolveLevels({ other: { paths: ["app/models/*.rb"] } });
      await expect(main({ ...(await app()), rubyRoot: dir, levels }, [])).rejects.toThrow(
        "app/models/empty.rb is claimed by two levels",
      );
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it.runIf(hasRuby)("fails below a minimum", async () => {
    captured();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await main(await app(), ["--min-api", "80"])).toBe(1);
    expect(error).toHaveBeenCalledWith("port api parity 75.0% is below the floor of 80%");
    expect(await main(await app(), ["--min-api", "75"])).toBe(0);
    const run = async (floor: number) =>
      main({ ...(await app()), levels: resolveLevels({ models: { floor } }) }, []);
    expect(await run(81)).toBe(1);
    expect(error).toHaveBeenCalledWith("port models parity 80.0% is below the floor of 81%");
    expect(await run(80)).toBe(0);
    expect(await main({ ...(await app()), floors: { api: 80 } }, [])).toBe(1);
  });

  const POST = {
    "rails/app/models/post.rb": "class Post\n  has_one :a\n  has_one :b\n  def c; end\nend\n",
    "rails/Gemfile.lock":
      "GEM\n  specs:\n    nope (1.0)\n    rails (8.0.1)\n\nDEPENDENCIES\n  nope\n  rails\n",
    "port/app/models/post.ts": 'class Post { static { this.hasOne("a"); } c() {} }\n',
  };

  it.runIf(hasRuby)("checks a minimum and a floor of every surface", async () => {
    captured();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await withApp(POST, {}, async (app) => {
      const levels = resolveLevels({}, undefined, { deps: 60 });
      const floored = { ...app, levels, floors: { models: 60 } };
      expect(await main(app, ["--surface", "models", "--min-models", "51"])).toBe(1);
      expect(await main(floored, ["models"])).toBe(1);
      expect(await main(floored, ["models", "--min-models", "50"])).toBe(0);
      expect(await main(floored, ["--surface", "deps"])).toBe(1);
      expect(error).toHaveBeenLastCalledWith("app gems parity 50.0% is below the floor of 60%");
      expect(await main(floored, ["--surface", "deps", "--min-deps", "50"])).toBe(0);
      await expect(main(app, ["--min-deps", "50"])).rejects.toThrow("the deps surface is not run");
      await rm(path.join(app.rubyRoot, "Gemfile.lock"));
      expect(await main({ ...app, surfaces: ["models", "deps"] }, ["--level", "models"])).toBe(0);
      await expect(main(app, ["--surface"])).rejects.toThrow("unknown surface ; known: api");
    });
  });

  it.runIf(hasRuby)("raises the floors of the config and never lowers them", async () => {
    const lines = captured();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const config = (floors: string) =>
      `export default {\n  rails: { root: "rails" },\n  port: { root: "port" }, // here${floors}\n};\n`;
    await withApp({ ...POST, "parity.config.ts": config("") }, {}, async (_, dir) => {
      const configFile = path.join(dir, "parity.config.ts");
      const read = () => readFile(configFile, "utf8");
      const run = async (floors: FloorsConfig, ...args: string[]) => {
        const roots = { rails: { root: "rails" }, port: { root: "port" } };
        return main(resolveApp({ ...roots, floors }, configFile), ["--write-floors", ...args]);
      };
      expect(await run({})).toBe(0);
      expect(lines.at(-1)).toBe("raised floors: api 100%, models 50%");
      const written = config("\n  floors: { api: 100, models: 50 },");
      expect(await read()).toBe(written);
      expect(await run({ api: 100, models: 50 })).toBe(0);
      expect(lines.at(-1)).toBe("no floor to raise");
      expect(await run({ api: 100, models: 50 }, "--surface", "deps")).toBe(0);
      expect(lines.at(-1)).toBe("raised floors: deps 50%");
      await writeFile(configFile, config("\n  floors: { api: 70, models: 60 },"));
      expect(await run({ api: 70, models: 60 })).toBe(1);
      expect(await read()).toBe(written.replace("50", "60"));
      const spread = config("\n  floors: { ...SHARED },");
      await writeFile(configFile, spread);
      await expect(run({ api: 70 })).rejects.toThrow("needs floors as a literal object");
      expect(await read()).toBe(spread);
      await expect(run({}, "--json")).rejects.toThrow("--json checks no floor");
      await expect(run({}, "--level", "models")).rejects.toThrow("--level checks no floor");
    });
  });

  it.runIf(hasRuby)("raises a floor to the share of the level it is checked against", async () => {
    captured();
    const test = (name: string) => `class T\n  test "${name}" do\n  end\nend\n`;
    const files = {
      "rails/test/a_test.rb": test("a"),
      "rails/test/old/b_test.rb": test("b"),
      "port/test/old/b.test.ts": 'it("b", () => {});\n',
      "parity.config.ts": "export default {};\n",
    };
    await withApp(
      files,
      { other: { paths: ["test/old/**"] }, tests: { paths: ["test/*"] } },
      async (app, dir) => {
        const configFile = path.join(dir, "parity.config.ts");
        expect(await main({ ...app, configFile }, ["tests", "--write-floors"])).toBe(0);
        expect(await readFile(configFile, "utf8")).toBe(
          "export default { floors: { tests: 0 } };\n",
        );
      },
    );
  });

  it("counts a share of a whole percent as that percent", () => {
    const items = Array.from({ length: 100 }, (_, i) => ({
      name: `m${i}`,
      line: i,
      status: i < 57 ? ("matched" as const) : ("missing" as const),
    }));
    const file = { rubyFile: "app/models/a.rb", tsFile: null, extra: [], items };
    const results = [{ ...file, surface: "api" as const }];
    const { surfaces } = buildReport("app", resolveLevels(), ["api"], results);
    expect(surfaces.api?.score).toBe(57);
  });

  it("edits the floors of a config as it is written", () => {
    const raise = (source: string) => raiseFloors(source, "p.ts", { api: 92.19, tests: 80 }).source;
    expect(raise("export default { floors: { api: 90 /* a */, } } satisfies C;")).toBe(
      "export default { floors: { api: 92.1 /* a */, tests: 80, } } satisfies C;",
    );
    expect(raise("export default defineParityConfig({ floors: {} });")).toBe(
      "export default defineParityConfig({ floors: { api: 92.1, tests: 80 } });",
    );
    expect(raise("export default {\n  floors: {\n    api: 95 // a\n  }\n};")).toBe(
      "export default {\n  floors: {\n    api: 95, // a\n    tests: 80\n  }\n};",
    );
    expect(raise("export default { name: 'a' // a\n};")).toBe(
      "export default { name: 'a', // a\nfloors: { api: 92.1, tests: 80 }\n};",
    );
    for (const config of [
      "load()",
      "CONFIG",
      "{ ...SHARED }",
      '{ ["floors"]: { api: 95 } }',
      "Object.assign({}, SHARED)",
    ]) {
      expect(() => raise(`export default ${config};`)).toThrow("the config as a literal object");
    }
    for (const floors of [
      "floors: FLOORS",
      "floors",
      "floors: { ...SHARED }",
      "floors: { [A]: 95 }",
    ]) {
      expect(() => raise(`export default { ${floors} };`)).toThrow("floors as a literal object");
    }
    expect(() => raise("export default { floors: { models: F } };")).toThrow(
      "floors.models as a literal number",
    );
  });

  it.runIf(hasRuby)("does not check a floor with nothing to count", async () => {
    captured();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const levels = resolveLevels(
      { models: { floor: 80, exclude: [{ path: "app/models/**", reason: "later" }] } },
      undefined,
      { schema: 80, deps: 80 },
    );
    expect(await main({ ...(await app()), levels }, [])).toBe(0);
    expect(error.mock.calls.flat()).toEqual(
      ["schema", "models", "gems"].map(
        (l) => `port ${l} has nothing to count, so its floor of 80% is not checked`,
      ),
    );
  });

  it.runIf(hasRuby)("overrides a config floor with a minimum", async () => {
    captured();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const config = { rails: { root: "../rails" }, port: { root: "." } };
    const floored = resolveApp(
      { ...config, floors: { api: 90, tests: 90 } },
      path.join(PORT, "parity.config.ts"),
    );
    expect(await main(floored, ["--min-api", "50", "--min-tests", "50"])).toBe(0);
    expect(await main(floored, ["--min-api", "50"])).toBe(1);
    expect(await main(floored, ["--min-tests", "50"])).toBe(1);
  });

  it.runIf(hasRuby)("lists an exclusion that matches no item of its level", async () => {
    const lines = captured();
    const reason = "later";
    const exclude = [
      { path: "app/helpers/x.rb", reason },
      { path: "app/models/book.rb", item: "Book#typo", reason },
      { path: "app/models/book.rb", item: "Book#cover_url", reason },
    ];
    await main({ ...(await app()), levels: resolveLevels({ models: { exclude } }) }, []);
    expect(lines.filter((l) => l.includes("matches no item"))).toEqual([
      "  exclusion app/helpers/x.rb matches no item of this level",
      "  exclusion app/models/book.rb Book#typo matches no item of this level",
    ]);
  });

  it.runIf(hasRuby && existsSync(WRITEBOOK.rubyRoot))(
    "puts every item of writebook in one level",
    async () => {
      const results = await compareApp(WRITEBOOK, await extractRuby(WRITEBOOK));
      const { levels, overall } = buildReport(
        WRITEBOOK.name,
        WRITEBOOK.levels,
        ["api", "tests"],
        results,
      );
      const key = (file: string, i: { name: string; line: number }) =>
        `${file}:${i.line} ${i.name}`;
      const extracted = results.flatMap((r) => r.items.map((i) => key(r.rubyFile, i)));
      const placed = Object.values(levels).flatMap((l) => l.items.map((i) => key(i.rubyFile, i)));
      expect(extracted.length).toBeGreaterThan(600);
      expect(placed.sort()).toEqual(extracted.sort());
      expect(Object.values(levels).reduce((n, l) => n + l.total, 0)).toBe(extracted.length);
      expect(overall.total).toBe(extracted.length);
    },
  );

  it.runIf(hasRuby)("counts actions, filters and permitted keys of a controller", async () => {
    const files = {
      "rails/app/controllers/books_controller.rb": `class BooksController < ApplicationController
  before_action :set_book, :check!, only: %i[ show bulk_edit ]
  before_action :set_user, except: :index, if: :signed_in?
  skip_before_action :verify, if: -> { api? }
  around_action { |_, action| action.call }
  after_action AuditLog
  before_action(*CALLBACKS)
  before_action :audit, only: ACTIONS
  rate_limit to: 10, only: :create
  def index; end
  def show; end
  def helper; end
  private :helper
  private def secret; end
  def bulk_edit; end
  private
    def book_params = params.require(:book).permit(:title, :sub_title, tags: [], meta: {}, author: [:name], links: LINKS)
    def page_params = params.expect(page: [:body, notes: [[:text]]])
    def shelf = params.require(:shelf).permit(*KEYS) + params.permit(*KEYS)
    def again = params.require(:book).permit(:title)
    def local
      page = params.require(:page)
      page.permit(:pinned); params = other; params.permit(:stray)
      [1].each { |page| page.permit(:not_a_param) }
    end
    def set_book; end
end
`,
      "port/app/controllers/books-controller.ts": `export class BooksController extends ApplicationController {
  static {
    this.beforeAction(":setBook", ":checkBang", { only: ["bulkEdit", "show"] });
    this.beforeAction(":setUser", { except: ["index", "show"], if: ":isSignedIn" });
    this.skipBeforeAction(":verify", { if: () => this.isApi() });
    this.aroundAction(async (_, action) => action());
    this.afterAction(AuditLog);
    this.beforeAction(...CALLBACKS);
    this.beforeAction(":audit", { only: ["show"] });
    this.rateLimit({ to: 10, only: "create" });
  }
  index() {}
  helper() {}
  bulkEdit() {}
  private bookParams() {
    return (this.params.require("book") as Parameters).permit("title", { tags: [], meta: {}, author: ["name"], links });
  }
  local() {
    const page = this.params.require("page");
    page.permit("pinned"); const params = other(); params.permit("stray");
    [1].forEach((page) => page.permit("notAParam"));
  }
  shelf() { return [this.params.require("shelf").permit(...KEYS), this.params.permit("name"), book.permit(...KEYS)]; }
  private pageParams() { return this.params.expect({ page: ["body", { notes: [["text"]] }] }); }
}
`,
    };
    await withApp(files, { controllers: { filters: ["rate_limit"] } }, async (app) => {
      const [{ items }] = await compareApp(app, await extractRuby(app));
      const named = (status: string): string[] =>
        items.filter((i) => i.status === status).map((i) => `${i.kind} ${i.name}`);
      expect(named("missing")).toEqual([
        "action BooksController#show",
        "method BooksController#secret",
        "method BooksController#again",
        "method BooksController#set_book",
        "filter before_action :set_user, except: [index], if: [signed_in?]",
        "filter before_action :audit, only: …",
        "permitted key permit book[sub_title]",
        "permitted key permit *",
        "permitted key permit book[title]",
      ]);
      expect(named("matched")).toHaveLength(25);
      expect(named("matched")).toContain("permitted key permit page[pinned]");
      const [bare] = await compareApp(app, await extractRuby({ ...app, levels: resolveLevels() }));
      expect(bare.items).toHaveLength(items.length - 1);
    });
  });

  it.runIf(hasRuby)("lists templates, partials, layouts and helpers", async () => {
    const paths = ["app/views/**", "app/helpers/**", "app/components/**"];
    const lines = captured();
    const files = {
      "rails/app/views/user_books/show_all.html.erb": "",
      "rails/app/views/user_books/index.json.jbuilder": "",
      "rails/app/views/user_books/feed.atom.builder": "",
      "rails/app/views/user_books/old.html.haml": "",
      "rails/app/views/user_books/main_logo.svg": "",
      "rails/app/views/user_books/doc.pdf.xyz": "",
      "rails/app/components/nav_bar.html.erb": "",
      "rails/app/components/nav_bar.rb": "class NavBar\n  def links; end\nend\n",
      "rails/app/views/user_books/index.turbo_stream": "",
      "port/app/components/nav-bar.html.tse": "",
      "port/app/views/user-books/main-logo.svg": "",
      "rails/app/views/user_books/_side_bar.turbo_stream.erb": "",
      "rails/app/views/layouts/application.html.erb": "",
      "rails/app/helpers/books_helper.rb": "module BooksHelper\n  def cover; end\nend\n",
      "port/app/views/user-books/show-all.html.tse": "",
      "port/app/views/user-books/index.json.ts": "",
      "port/app/views/user-books/_side-bar.turbo_stream.tse": "",
      "port/app/helpers/books-helper.ts": "export const BooksHelper = { cover() {} };",
    };
    await withApp(files, { views: { paths } }, async (app) => {
      await main(app, ["--level", "views"]);
      expect(lines.splice(0)).toEqual([
        "app views: 6/12 (50.0%), 6/12 files ported, 2 of the rest blocked, 0 excluded",
        "  app/components/nav_bar.rb → (no TS file): 0/1",
        "      - NavBar#links (app/components/nav_bar.rb:2)",
        "  templates: 4/8",
        "  app/components/nav_bar.html.erb → app/components/nav-bar.html.tse: 1/1",
        "  app/views/user_books/doc.pdf.xyz → (no TS file): 0/1",
        "      - doc.pdf.xyz (app/views/user_books/doc.pdf.xyz:1) [blocked: trails has no renderer for it]",
        "  app/views/user_books/feed.atom.builder → (no TS file): 0/1",
        "      - feed.atom.builder (app/views/user_books/feed.atom.builder:1)",
        "  app/views/user_books/index.json.jbuilder → app/views/user-books/index.json.ts: 1/1",
        "  app/views/user_books/index.turbo_stream → (no TS file): 0/1",
        "      - index.turbo_stream (app/views/user_books/index.turbo_stream:1)",
        "  app/views/user_books/main_logo.svg → app/views/user-books/main-logo.svg: 1/1",
        "  app/views/user_books/old.html.haml → (no TS file): 0/1",
        "      - old.html.haml (app/views/user_books/old.html.haml:1) [blocked: trails has no port of the haml gem]",
        "  app/views/user_books/show_all.html.erb → app/views/user-books/show-all.html.tse: 1/1",
        "  partials: 1/1",
        "  app/views/user_books/_side_bar.turbo_stream.erb → app/views/user-books/_side-bar.turbo_stream.tse: 1/1",
        "  layouts: 0/1",
        "  app/views/layouts/application.html.erb → (no TS file): 0/1",
        "      - application.html.erb (app/views/layouts/application.html.erb:1)",
        "  helpers: 1/1",
        "  app/helpers/books_helper.rb → app/helpers/books-helper.ts: 1/1",
      ]);
      const levels = resolveLevels({ views: { extensions: { haml: "tse", erb: "vue" } } });
      await main({ ...app, levels }, ["--level", "views", "--json"]);
      const { views } = (JSON.parse(lines[0]) as { levels: { views: LevelReport } }).levels;
      const blocked = views.items.filter((i) => i.status === "blocked");
      expect(blocked.map((i) => i.name)).toEqual(["doc.pdf.xyz"]);
      expect(views).toMatchObject({ matched: 3, total: 10 });
    });
  });

  it.runIf(hasRuby)("reads a gem's routing blocks, and no constant, def or require", async () => {
    const lines = captured();
    const files = {
      "rails/config/routes.rb": `require "sidekiq/web"
ID = /\\d+/
Rails.application.routes.draw do
  PAGE = "x"; A, B = 1, 2; X &&= 3; Routes::Y ||= 2
  class Constraint; def matches?(r) = r.get("a"); end
  def admin(name) = get(name)
  is_admin = ->(u) { u.admin? }; @x = 1; ENV["A"] && require("y")
  require "sidekiq/web" if ENV["A"]
  begin; require "z"; rescue LoadError; Z = nil; end; case ENV["X"]; when "a" then require "z"; else W = 1; end
  devise_scope(:user) do
    get "in", to: "s#new"
    get "out", to: "s#destroy"
  end
  authenticate(:user) { get "a", to: "a#a" }
  authenticated(:user, ->(u) { u.admin? }) { get "b", to: "a#b" }
  unauthenticated { get "c", to: "a#c" }
  if ENV["ADMIN"]
    get "d", to: "a#d"
    get "e", to: "a#e"
  end
  tenant(Admin) { get "f", to: "a#f" }
  flash "now"
end
`,
      "port/config/routes.ts": `import { Trails } from "@blazetrails/trailties";
Trails.application.routes().draw(function () {
  this.get("in", { to: "s#new" }); this.get("out", { to: "s#destroy" });
  this.get("a", { to: "a#a" }); this.get("b", { to: "a#b" }); this.get("c", { to: "a#c" });
});
`,
    };
    await withApp(files, {}, async (app) => {
      await main(app, ["--level", "routes"]);
      expect(lines).toEqual([
        "app routes: 5/8 (62.5%), 1/1 files ported, 3 of the rest unresolved, 4 routing calls not read, 0 excluded",
        "  config/routes.rb → config/routes.ts: 5/8",
        '      - if ENV["ADMIN"] (config/routes.rb:17) [not read, 2 routing calls inside] [unresolved]',
        '      - tenant(Admin) { get "f", to: "a#f" } (config/routes.rb:21) [Admin is not a literal, 1 routing call inside] [unresolved]',
        '      - flash "now" (config/routes.rb:22) [trails-parity cannot expand it] [unresolved]',
      ]);
    });
  });

  it.runIf(hasRuby)("compares the table config/routes.rb draws with the port's", async () => {
    const lines = captured();
    const files = {
      "rails/config/routes.rb": `Rails.application.routes.draw do
  concern(:closable) { resource :closure, only: :show }
  root "rooms#index"
  resources(:rooms, only: %i[ index show ], concerns: :closable) { get(:preview, on: :member); collection { delete :clear } }
  namespace(:admin) { draw :pens }
  scope("(:locale)", locale: /en|nl/) { get "join/:join_code", to: "joins#new", as: :join }
  match "both", to: "rooms#both", via: [:get, :post]
  get "old", to: redirect("/new")
  mount Sidekiq::Web => "/sidekiq"
  direct(:avatar) { |user| user }; resolve("Basket") { [:basket] }
  PAGES.each { |page| get page, to: "pages#show" }
  devise_for :users
  get "help", to: Routes::HELP
  get "gone", to: "a#gone"
end
Rails.application.routes.append { get "later", to: "a#later" }
`,
      "rails/config/routes/pens.rb": "resources :pens, only: :new\n",
      "port/config/routes.ts": `import { Trails } from "@blazetrails/trailties";
class SidekiqWeb { static call() {} }
Trails.application.routes().draw(function () {
  this.concern("closable", null, () => this.resource("closure", { only: "show" }));
  this.root("rooms#index");
  this.resources("rooms", { only: ["index", "show"], concerns: "closable" }, () => { this.get(":preview", { on: "member" }); this.collection(() => this.delete(":clear")); });
  this.namespace("admin", null, {}, () => this.draw("pens"));
  this.scope("(:locale)", { locale: /en|nl/ }, () => this.get("join/:joinCode", { to: "joins#create", as: "enter" }));
  this.match("both", { to: "rooms#both", via: ["GET", "POST"] });
  this.get("old", { to: this.redirect("/new") }); this.mount(SidekiqWeb, null, { at: "/sidekiq" });
  this.direct("avatar", {}, () => "x"); this.resolve("Basket", () => ["basket"]);
  this.get("extra", { to: "a#extra" });
});
`,
      "port/config/routes/pens.ts":
        'export function drawRoutes() { this.resources("pens", { only: "new" }); }\n',
    };
    const exclude = ["GET /gone", "GET /never"].map((route) => ({ route, reason: "retired" }));
    await withApp(files, { routes: { exclude } }, async (app) => {
      await main(app, ["--level", "routes"]);
      expect(lines).toEqual([
        "app routes: 12/18 (66.7%), 2/2 files ported, 4 of the rest unresolved, 4 routing calls not read, 1 named differently, 1 excluded",
        "  exclusion GET /never matches no item of this level",
        "  config/routes.rb → config/routes.ts: 11/17, 1 excluded",
        "      - GET (/:locale)/join/:join_code(.:format) joins#new (config/routes.rb:6) [joins#new → joins#create] [name: join → enter]",
        "      - GET /gone(.:format) a#gone (config/routes.rb:14) [excluded: retired]",
        '      - PAGES.each { |page| get page, to: "pages#show" } (config/routes.rb:11) [not read, 1 routing call inside] [unresolved]',
        "      - devise_for :users (config/routes.rb:12) [trails-parity cannot expand it] [unresolved]",
        '      - get "help", to: Routes::HELP (config/routes.rb:13) [Routes::HELP is not a literal] [unresolved]',
        '      - Rails.application.routes.append { get "later", to: "a#later" } (config/routes.rb:16) [not read, 1 routing call inside] [unresolved]',
        "      - GET /extra(.:format) a#extra (config/routes.rb:1) [only in config/routes.ts]",
        "  config/routes/pens.rb → config/routes.ts: 1/1",
      ]);
      await writeFile(path.join(app.tsRoot, "config/routes.ts"), "globalThis.isDrawn = true;");
      await main({ ...app, levels: resolveLevels({ routes: { disabled: { reason: "x" } } }) }, []);
      expect(globalThis).not.toHaveProperty("isDrawn");
    });
  });

  it.runIf(hasRuby)("counts the declarations of jobs, mailers and channels", async () => {
    const lines = captured();
    const files = {
      "rails/app/jobs/sync_job.rb": `class SyncJob < ApplicationJob
  queue_as :low
  retry_on Net::OpenTimeout, wait: 5.seconds, attempts: 3
  discard_on ActiveJob::DeserializationError
  before_perform :check!
  def perform(user) = user.sync
end`,
      "port/app/jobs/sync-job.ts": `export class SyncJob { static {
  this.queueAs("low"); this.retryOn(OpenTimeout, { wait: seconds(5), attempts: 4 });
  this.discardOn(DeserializationError); this.beforePerform(":checkBang");
} async perform(user: User) {} }`,
      "rails/app/mailers/post_mailer.rb": `class PostMailer < ApplicationMailer
  default from: "a@b.com", reply_to: -> { reply }
  layout "mailer"
  def published = mail(to: "x")
end`,
      "port/app/mailers/post-mailer.ts": `export class PostMailer { static {
  this.default({ from: "c@b.com", replyTo: () => this.reply() }); this.layout("mailer");
} async published() {} }`,
      "rails/app/views/post_mailer/published.html.erb": "",
      "rails/app/views/post_mailer/published.text.erb": "",
      "port/app/views/post-mailer/published.html.tse": "",
      "rails/app/channels/room_channel.rb": `class RoomChannel < ApplicationCable::Channel
  def subscribed = stream_from("room_#{params[:id]}_all")
  def speak(data) = stream_for(@room) || stream_from("other")
end`,
      "port/app/channels/room-channel.ts":
        "export class RoomChannel { subscribed() { this.streamFrom(`room_${id}_all`); } speak() { this.streamFor(room); } }",
    };
    await withApp(files, {}, async (app) => {
      await main(app, ["--level", "jobs"]);
      expect(lines.splice(0)).toEqual([
        "app jobs: 11/14 (78.6%), 3/3 files ported, 0 excluded",
        "  jobs: 4/5 (80.0%), 0 excluded",
        "  mailers: 3/4 (75.0%), 0 excluded",
        "  channels: 4/5 (80.0%), 0 excluded",
        "  app/channels/room_channel.rb → app/channels/room-channel.ts: 4/5 (methods 1/1, actions 1/1, streams 2/3)",
        '      - stream_from "other" (app/channels/room_channel.rb:3)',
        "  app/jobs/sync_job.rb → app/jobs/sync-job.ts: 4/5 (methods 1/1, declarations 3/4)",
        "      - retry_on Net::OpenTimeout, wait: …, attempts: [3] (app/jobs/sync_job.rb:3)",
        "  app/mailers/post_mailer.rb → app/mailers/post-mailer.ts: 3/4 (actions 1/1, defaults 1/2, declarations 1/1)",
        '      - default from: "a@b.com" (app/mailers/post_mailer.rb:2)',
        "      PostMailer#published renders app/views/post_mailer/published.html.erb → app/views/post-mailer/published.html.tse",
        "      PostMailer#published renders app/views/post_mailer/published.text.erb → missing",
      ]);
      const levels = resolveLevels({ jobs: { mailers: { disabled: { reason: "no mail" } } } });
      await main({ ...app, levels }, ["--level", "jobs"]);
      expect(lines[0]).toBe("app jobs: 8/10 (80.0%), 2/2 files ported, 4 excluded");
      expect(lines[2]).toBe("  mailers: disabled (no mail), 4 excluded");
    });
  });

  it.runIf(hasRuby)("lists the unported Rails APIs an app calls", async () => {
    const lines = captured();
    const entity = (instance: object, more = {}) => ({
      ...{ includes: [], extends: [], class: {}, instance, ...more },
    });
    const entities = {
      "ActiveRecord::Base": entity({}, { extends: ["Querying"], includes: ["Callbacks", "Tidy"] }),
      "ActiveRecord::ClassMethods": entity({ hide: ["t.rb:1", "unported"] }),
      "ActiveRecord::Tidy": entity({}),
      "ActiveRecord::Querying": entity({
        where: ["q.rb:1", "ported"],
        unscoped: ["d.rb:1", "ported"],
      }),
      "ActiveRecord::QueryMethods": entity({ where: ["m.rb:1", "ported"] }),
      "ActiveRecord::Relation": entity({
        find_or_initialize_by: ["r.rb:2", "ported"],
        load_async: ["r.rb:9", "unported"],
      }),
      "ActiveRecord::Callbacks::ClassMethods": entity({ after_save: ["c.rb:3", "unported"] }),
      "ActiveRecord::Callbacks": entity({}),
      "ActionView::Base": entity({ link_to: ["u.rb:5", "unported"] }),
      Object: entity({ present: ["o.rb:1", "skipped"] }),
    };
    const files = {
      "rails.json": JSON.stringify({ version: "v1", entities }),
      "rails/app/models/post.rb": `class Post < ActiveRecord::Base
  include Hideable
  scope :recent, -> { where(a: 1) }
  def go = self.class.recent.load_async && @x.hide.present && title && puts
  def set = Post.hide ||= Post.unscoped.find_or_initialize_by(a: 1).each_tag(&:nme)
end
module Hideable
  included { after_save :go }
end`,
      "rails/app/views/posts/show.html.erb":
        "<p>\n<% # to %><%= link_to Post.where(a: 1).load_async do %>",
    };
    await withApp(files, {}, async (app, dir) => {
      await expect(main(app, ["--readiness"])).rejects.toThrow("no Rails manifest");
      await main({ ...app, manifest: `${dir}/rails.json` }, ["--readiness", "--missing"]);
      expect(lines.at(-1)!.split("\n").slice(1)).toEqual([
        "  models: 6 calls to Rails, 2 to 2 unported APIs, 1 to names trails does not mirror, 2 on an unresolved receiver, 5 to an unknown method, 0 to gems trails covers, 0 to gems with no port",
        "      - ActiveRecord::Relation#load_async (r.rb:9): 1",
        "          app/models/post.rb:4",
        "      - ActiveRecord::Callbacks::ClassMethods#after_save (c.rb:3): 1",
        "          app/models/post.rb:8",
        "      ? skipped Object#present: 1 (o.rb:1)",
        "      ? unresolved @x.hide: 1 (app/models/post.rb:4)",
        "      ? unresolved each_tag { it }.nme: 1 (app/models/post.rb:5)",
        "      ? undefined Post.scope: 1 (app/models/post.rb:3)",
        "      ? undefined Post.title: 1 (app/models/post.rb:4)",
        "      ? undefined Post.unscoped.find_or_initialize_by.each_tag: 1 (app/models/post.rb:5)",
        "      ? undefined Post.hide: 1 (app/models/post.rb:5)",
        "      ? undefined Post.hide=: 1 (app/models/post.rb:5)",
        "  views: 3 calls to Rails, 2 to 2 unported APIs, 0 to names trails does not mirror, 0 on an unresolved receiver, 0 to an unknown method, 0 to gems trails covers, 0 to gems with no port",
        "      - ActiveRecord::Relation#load_async (r.rb:9): 1",
        "          app/views/posts/show.html.erb:2",
        "      - ActionView::Base#link_to (u.rb:5): 1",
        "          app/views/posts/show.html.erb:2",
      ]);
    });
  });

  it.runIf(hasRuby)("parses again only the files that changed", async () => {
    const files = {
      "rails/app/models/a.rb": "class A\n  def a; end\nend\n",
      "rails/app/models/b.rb": "class B\n  def b; end\nend\n",
      "rails/test/models/a_test.rb": 'test "é" do end\n',
      "rails/db/schema.rb": "ActiveRecord::Schema[8.1].define(version: 1) do\nend\n",
      "port/db/schema.ts":
        'export default Schema("8.1").define({ version: 1 }, async (s) => {});\n',
      "port/app/models/a.ts": "export class A { a() {} }",
      "port/app/models/b.ts": "export class B { b() {} }",
      "port/test/models/a.test.ts": 'it("é", () => {});\n',
    };
    await withApp(files, {}, async (app, dir) => {
      const run = async (levels = app.levels): Promise<string[]> => {
        const cache = await ExtractCache.open({ ...app, levels });
        const ruby = await extractRuby(app, cache);
        const results = await compareApp(app, ruby, cache);
        results.push(...(await compareSchema(app, ruby, cache)));
        await cache.save();
        const statuses = results.flatMap((r) => r.items).map((i) => i.status);
        expect(statuses).toEqual(["matched", "matched", "matched", "matched"]);
        return cache.parsed;
      };
      expect(await run()).toHaveLength(8);
      expect(existsSync(path.join(dir, "port/tmp/cache/app-parity.json"))).toBe(true);
      expect(await run()).toEqual([]);
      const cache = await ExtractCache.open(app);
      expect(Object.keys(await extractRuby(app, cache, "no-such-ruby"))).toHaveLength(4);
      await write(dir, { "rails/app/models/a.rb": "class A\n  # A\n  def a; end\nend\n" });
      expect(await run()).toEqual(["app/models/a.rb"]);
      await write(dir, { "port/app/models/b.ts": "export class B { c() {} b() {} }" });
      expect(await run()).toEqual(["app/models/b.ts"]);
      await write(dir, { "port/db/schema.ts": `\n${files["port/db/schema.ts"]}` });
      expect(await run()).toEqual(["db/schema.ts"]);
      expect(await run(resolveLevels({ controllers: { filters: ["audit"] } }))).toHaveLength(8);
      const upgraded = await ExtractCache.open(app, "ruby 9");
      expect(await extractRuby(app, upgraded)).toBeDefined();
      expect(upgraded.parsed).toHaveLength(4);
      await write(dir, { "rails/app/models/a.rb": files["rails/app/models/a.rb"] });
      expect(await run()).toEqual([]);
      await write(dir, { "port/tmp/cache/app-parity.json": "{" });
      expect(await run()).toHaveLength(8);
    });
  });

  it("keeps the cache in the git common dir, which worktrees share", async () => {
    const files = {
      "repo/.git/worktrees/w/commondir": "../..\n",
      "w/.git": "gitdir: ../repo/.git/worktrees/w\n",
    };
    await withApp(files, {}, async (_, dir) => {
      const file = await cacheFile(path.join(dir, "repo/app"));
      expect(path.dirname(file)).toBe(path.join(dir, "repo/.git/parity-cache/app"));
      expect(await cacheFile(path.join(dir, "w/app"))).toBe(file);
      expect(await cacheFile(path.join(dir, "w/other"))).not.toBe(file);
    });
  });

  it.runIf(hasRuby && existsSync(WRITEBOOK.rubyRoot))(
    "finds no difference between writebook's schemas",
    async () => {
      const [result, ...migrations] = await compareSchema(WRITEBOOK, await extractRuby(WRITEBOOK));
      expect(migrations).toHaveLength(7);
      expect(migrations.every((m) => m.tsFile !== null)).toBe(true);
      expect(result).toMatchObject({ rubyFile: "db/schema.rb", tsFile: "db/schema.ts" });
      expect(result.items.length).toBeGreaterThan(100);
      expect(result.items.filter((i) => i.status !== "matched")).toEqual([]);
      expect(result.extra).toEqual([]);
    },
  );

  it.runIf(hasRuby)("compares structure.sql, once its dialect is known", async () => {
    const lines = captured();
    const unread = "db/structure.sql is not read: set levels.schema.structureSqlDialect";
    const dir = await mkdtemp(path.join(tmpdir(), "app-parity-"));
    try {
      await mkdir(path.join(dir, "db"));
      await writeFile(
        path.join(dir, "db/structure.sql"),
        "CREATE TABLE books (id real, CHECK ((((id > 1) OR (id < 0)) AND (id <> 5))), CHECK (((((id > 1) OR (id > 3)) AND (id > 4)) OR (id > 5))), CHECK (((id > 1) OR ((id > 2) AND (id < 9)))));\n",
      );
      expect(await main({ ...(await app()), rubyRoot: dir }, ["schema", "--missing"])).toBe(0);
      expect(lines).toEqual([
        "port surfaces:",
        "  schema: 0/0 (n/a), 0 excluded",
        `port schema: ${unread}`,
        "port overall: 0/0 (n/a), 0 excluded, strict n/a",
      ]);
      await write(dir, { "db/migrate/1_create_books.rb": "" });
      await main({ ...(await app()), rubyRoot: dir }, ["schema", "--level", "schema"]);
      expect(lines.slice(4)).toEqual([
        `port schema: 0/1 (0.0%), 0/1 files ported, 0 excluded, ${unread}`,
        "  migrations: 0/1",
        "  db/migrate/1_create_books.rb → (no TS file): 0/1",
        "      - 1_create_books.rb (db/migrate/1_create_books.rb:1)",
      ]);
      await write(dir, {
        "config/database.yml":
          "development:\n  adapter: <%= ENV['DB'] %>\nproduction:\n  adapter: sqlite3\n  url: postgres://db/books\n",
        "port/db/schema.ts": `await Schema.get(8).define({ version: 0 }, async (ctx) => {
          await ctx.enableExtension("plpgsql");
          await ctx.createTable("books", { id: false }, (t) => { t.float("id", { limit: 8 });
            t.checkConstraint("(id > 1 OR id < 0) AND id <> 5"); t.checkConstraint("(id > 1 OR id > 3) AND id > 4 OR id > 5"); t.checkConstraint("(id > 1 OR id > 2) AND id < 9"); });
        });`,
      });
      const sqlite = 'type: "real" → "float"; limit: none → 8';
      for (const structureSqlDialect of [undefined, "sqlite"] as const) {
        const levels = resolveLevels({ schema: { structureSqlDialect, migrations: false } });
        const app = { rubyRoot: dir, tsRoot: `${dir}/port`, levels };
        const [result] = await compareSchema(app, await extractRuby(app));
        const { items, extra, unsupported } = result;
        const open = items.filter((i) => i.status !== "matched");
        expect([...open.map((i) => i.detail ?? i.name), ...extra, unsupported]).toEqual([
          structureSqlDialect ? sqlite : "limit: 24 → 8",
          "books checkConstraint id > 1 OR id > 2 AND id < 9",
          "books checkConstraint (id > 1 OR id > 2) AND id < 9",
          undefined,
        ]);
      }
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it("fails on a floor it would not check", async () => {
    const run = async (...args: string[]) => main(await app(), args);
    await expect(run("api", "--min-tests", "100")).rejects.toThrow("the tests surface is not run");
    const levels = resolveLevels({}, ["api"]);
    await expect(main({ ...(await app()), levels }, ["--min-tests", "90"])).rejects.toThrow(
      "the tests surface is not run",
    );
    await expect(run("--min-api=101")).rejects.toThrow("unknown option --min-api=101");
    await expect(run("--min-api", "")).rejects.toThrow("--min-api needs a numeric percentage");
    await expect(run("--json", "--min-api", "1")).rejects.toThrow("--json checks no minimum");
    await expect(run("--level", "models", "--min-api", "1")).rejects.toThrow(
      "--level checks no minimum",
    );
  });

  it("reads a test file with a gate wrapper of the app's own", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "app-parity-"));
    try {
      await mkdir(path.join(dir, "test"));
      await writeFile(
        path.join(dir, "test/a.test.ts"),
        'describeIfRedis("A", () => {\n  it("works", () => {});\n});\n',
      );
      const ruby = { "test/a_test.rb": { methods: [], tests: [{ name: "works", line: 1 }] } };
      expect(await compareApp({ tsRoot: dir, levels: resolveLevels() }, ruby)).toMatchObject([
        { surface: "tests", items: [{ name: "works", status: "matched" }] },
      ]);
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it("fails with one line when Ruby or the Rails app is missing", async () => {
    const unread = extractRuby(await app(), undefined, "no-such-ruby");
    await expect(unread).rejects.toThrow(/^ruby >= 3\.3 is needed.*$/);
    await expect(main({ ...(await app()), rubyRoot: "/no/such/app" }, [])).rejects.toThrow(
      "the Rails app /no/such/app is not a directory",
    );
  });

  it("rejects a config it cannot read", async () => {
    expect(() => resolveApp({ sources: [] }, "/a/parity.config.ts")).toThrow(
      "/a/parity.config.ts must export defineParityConfig",
    );
    const config = { rails: { root: "." }, port: { root: "." }, surfaces: ["views"] };
    expect(() => resolveApp(config, "/a/parity.config.ts")).toThrow("unknown surface views");
    const unset = { ...config, surfaces: undefined, readiness: {} };
    expect(() => resolveApp(unset, "/a/p.ts")).toThrow("readiness needs a manifest path");
    const dir = await mkdtemp(path.join(tmpdir(), "app-parity-"));
    try {
      await expect(findConfigFile(dir)).rejects.toThrow("no parity.config.ts found");
      const file = path.join(dir, "parity.config.ts");
      await writeFile(file, 'throw new Error("no\\n  such app");\n');
      await expect(loadApp(file)).rejects.toThrow(`cannot load ${file}: no such app`);
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

describe.runIf(hasRuby)("compareSchema", () => {
  let dir: string;
  const RUBY = "ActiveRecord::Schema[8.0].define(version: 2026_01_02_030405) do";
  const TS = "await Schema.get(8).define({ version: 2026_01_02_030405 }, async (ctx) => {";

  async function compare(
    rails: string,
    port: string | null,
    { ruby = RUBY, ts = TS, levels = resolveLevels() as ResolvedLevels } = {},
  ): Promise<FileResult> {
    await writeFile(path.join(dir, "rails/db/schema.rb"), `${ruby}\n${rails}\nend\n`);
    if (port !== null)
      await writeFile(path.join(dir, "port/db/schema.ts"), `${ts}\n${port}\n});\n`);
    const app = { rubyRoot: path.join(dir, "rails"), tsRoot: path.join(dir, "port"), levels };
    const [result] = await compareSchema(app, await extractRuby(app));
    return result;
  }

  const open = (result: FileResult) =>
    result.items
      .filter((i) => i.status !== "matched")
      .map((i) => `${i.name}: ${i.detail ?? i.status}`);

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "app-parity-schema-"));
    await mkdir(path.join(dir, "rails/db"), { recursive: true });
    await mkdir(path.join(dir, "port/db"), { recursive: true });
  });
  afterEach(() => rm(dir, { recursive: true }));

  it("does not report a difference in order, comments or names", async () => {
    const result = await compare(
      `enable_extension "plpgsql"
       create_table "books", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade, comment: "x" do |t|
         t.string "title", limit: 80, null: false
         t.decimal "price", precision: 10, scale: 2, default: "0.0"
         t.enum "status", enum_type: "book_status"
         t.index ["title"], name: "a", unique: true, where: "(price > 0)"
         t.index ["title"], name: "b"
         t.check_constraint "price > 0", name: "c"
       end
       create_table "edits", primary_key: ["a", "b"], force: :cascade do |t|
         t.integer "a"
         t.integer "b"
       end
       add_foreign_key "books", "edits", on_delete: :cascade`,
      `await ctx.enableExtension("pg_catalog.plpgsql");
       await ctx.createTable("edits", { primaryKey: ["a", "b"], force: "cascade" }, (t) => {
         t.integer("b");
         t.integer("a");
       });
       await ctx.createTable("books", { id: "uuid", default: () => "gen_random_uuid()" }, (t) => {
         t.enum("status", { enumType: "book_status" });
         t.decimal("price", { precision: 10, scale: 2, default: "0.0" });
         t.string("title", { limit: 80, null: false });
         t.index(["title"], { name: "y" });
         t.index(["title"], { name: "z", unique: true, where: "(price > 0)" });
         t.checkConstraint("price > 0", { name: "d" });
       });
       await ctx.addForeignKey("books", "edits", { onDelete: "cascade", name: "fk" });`,
    );
    expect(open(result)).toEqual([]);
    expect(result.extra).toEqual([]);
    expect(result.items).toHaveLength(14);
  });

  it("reports each difference with both values", async () => {
    const result = await compare(
      `enable_extension "citext"
       create_table "books", force: :cascade do |t|
         t.string "title", limit: 80, null: false
         t.integer "pages", default: 0
         t.boolean "hidden", default: false
         t.datetime "read_at", precision: 3
         t.string "isbn"
         t.index ["title"], name: "a", unique: true
       end
       create_table "edits", force: :cascade do |t|
         t.text "body"
       end
       add_foreign_key "books", "edits", on_delete: :cascade`,
      `await ctx.createTable("books", { force: "cascade" }, (t) => {
         t.text("title", { limit: 90 });
         t.integer("pages", { default: 1 });
         t.boolean("hidden");
         t.datetime("read_at");
         t.string("subtitle");
         t.index(["title"], { name: "a", where: "x" });
       });
       await ctx.createTable("pages", { force: "cascade" }, (t) => {});
       await ctx.addForeignKey("books", "edits");`,
      { ts: TS.replace("030405", "030406") },
    );
    expect(open(result)).toEqual([
      "version: version: 20260102030405 → 20260102030406",
      "extension citext: missing",
      'books.title: type: "string" → "text"; null: false → true; limit: 80 → 90',
      "books.pages: default: 0 → 1",
      "books.hidden: default: false → none",
      "books.read_at: precision: 3 → 6",
      "books.isbn: missing",
      'books index (title): unique: true → none; where: none → "x"',
      "edits: missing",
      "edits.id: missing",
      "edits.body: missing",
      'books foreign key → edits: onDelete: "cascade" → none',
    ]);
    expect(result.extra).toEqual(["books.subtitle", "pages", "pages.id"]);
    expect(result.items.find((i) => i.name === "edits.body")?.line).toBe(12);
  });

  it("expands join tables, references and timestamps to what a dump writes", async () => {
    const result = await compare(
      `create_join_table :books, :people
       create_table :edits do |t|
         t.references :person, null: false, foreign_key: true
         t.belongs_to :leafable, polymorphic: true
         t.string :a, :b
         t.timestamps
       end
       add_index :edits, :a, unique: true`,
      `await ctx.createTable("books_people", { id: false }, (t) => {
         t.bigint("book_id", { null: false });
         t.bigint("person_id", { null: false });
       });
       await ctx.createTable("edits", {}, (t) => {
         t.bigint("person_id", { null: false });
         t.string("leafable_type");
         t.bigint("leafable_id");
         t.string("a");
         t.string("b");
         t.datetime("created_at", { null: false });
         t.datetime("updated_at", { null: false });
         t.index(["person_id"], { name: "x" });
         t.index(["leafable_type", "leafable_id"], { name: "y" });
         t.index(["a"], { name: "z", unique: true });
       });
       await ctx.addForeignKey("edits", "people");`,
    );
    expect(open(result)).toEqual([]);
    expect(result.extra).toEqual([]);
  });

  it("expands references and foreign keys with the app's inflections", async () => {
    const files = {
      "rails/config/initializers/inflections.rb": `ActiveSupport::Inflector.inflections(:en) do |inflect|
  inflect.irregular "cactus", "cacti"
end`,
      "rails/db/schema.rb": `${RUBY}
  create_table("cacti")
  create_table("spines") { |t| t.references :cactus, foreign_key: true }
  add_foreign_key "needles", "cacti"
  create_join_table "cacti", "gardens"
end`,
      "port/db/schema.ts": `${TS}
  await ctx.createTable("cacti", {}, (t) => {});
  await ctx.createTable("spines", {}, (t) => { t.bigint("cactus_id"); t.index(["cactus_id"]); });
  await ctx.addForeignKey("spines", "cacti");
  await ctx.addForeignKey("needles", "cacti", { column: "cactus_id" });
  await ctx.createTable("cacti_gardens", { id: false }, (t) => {
    t.bigint("cactus_id", { null: false }); t.bigint("garden_id", { null: false });
  });
});`,
    };
    const lines = captured();
    await withApp(files, {}, (app) => main(app, ["schema", "--json"]).then(() => {}));
    const { items, files: compared } = (JSON.parse(lines[0]) as Report).levels.schema!;
    expect(items.filter((i) => i.status !== "matched")).toEqual([]);
    expect(items.map((i) => i.name)).toContain("spines foreign key → cacti");
    expect(compared.flatMap((f) => f.extra)).toEqual([]);
    const { "rails/db/schema.rb": _, ...others } = files;
    const structure = {
      ...others,
      "rails/db/structure.sql": `CREATE TABLE "spines" ("cactus_id" bigint, FOREIGN KEY ("cactus_id") REFERENCES "cacti" ("id"));
INSERT INTO "schema_migrations" (version) VALUES ('20260102030405');`,
      "port/db/schema.ts": `${TS}
  await ctx.createTable("spines", { id: false }, (t) => { t.bigint("cactus_id"); });
  await ctx.addForeignKey("spines", "cacti");
});`,
    };
    await withApp(structure, { schema: { structureSqlDialect: "sqlite" } }, (app) =>
      main(app, ["schema", "--json"]).then(() => {}),
    );
    const fromSql = (JSON.parse(lines[1]) as Report).levels.schema!;
    expect(fromSql.items.map((i) => `${i.name}: ${i.detail ?? i.status}`)).toEqual([
      "version: matched",
      "spines: matched",
      "spines.cactus_id: matched",
      "spines foreign key → cacti: matched",
    ]);
  });

  it("matches an infinite or NaN default", async () => {
    const rails = `create_table "a", id: false do |t|
         t.float "f", default: ::Float::INFINITY
         t.float "g", default: -::Float::INFINITY
         t.float "n", default: ::Float::NAN
         t.date "d", default: ::Float::INFINITY
         t.date "e", default: -::Float::INFINITY
         t.datetime "t", default: ::Float::INFINITY
         t.datetime "u", default: -::Float::INFINITY
         t.float "l", default: [::Float::INFINITY, 1.5], array: true
       end`;
    const port = `await ctx.createTable("a", { id: false }, (t) => {
         t.float("f", { default: Infinity });
         t.float("g", { default: -Infinity });
         t.float("n", { default: NaN });
         t.date("d", { default: Infinity });
         t.date("e", { default: -Infinity });
         t.datetime("t", { default: Infinity });
         t.datetime("u", { default: -Infinity });
         t.float("l", { default: [Infinity, 1.5], array: true });
       });`;
    expect(open(await compare(rails, port))).toEqual([]);
    expect(open(await compare(rails, port.replace("-Infinity", "Infinity")))).toEqual([
      'a.g: default: {"$code":"-Infinity"} → {"$code":"Infinity"}',
    ]);
  });

  it.each([
    ["int4range", "1...10", "new Range(1, 10, true)", "new Range(1, 10)"],
    ["int4range", "1..10", "new Range(1, 10)", "new Range(1, 11)"],
    ["int8range", "1...9223372036854775807", "new Range(1n, 9223372036854775807n, true)", "1"],
    ["int4range", "nil...10", "new Range(null, 10, true)", "new Range(0, 10, true)"],
    ["int4range", "1..nil", "new Range(1, null)", "new Range(null, 1)"],
    ["numrange", '"1.5"...::Float::INFINITY', 'new Range("1.5", null, true)', '"1.5"'],
    [
      "numrange",
      "-::Float::INFINITY..::Float::INFINITY",
      "new Range(-Infinity, Infinity)",
      "new Range(null, null)",
    ],
    [
      "daterange",
      '"2024-01-01"...::Float::INFINITY',
      'new Range("2024-01-01", null, true)',
      'new Range(null, "2024-01-01", true)',
    ],
    ["daterange", 'nil.."2024-01-01"', 'new Range(null, "2024-01-01")', "null"],
    [
      "tsrange",
      '"2024-01-01 00:00:00"..."2025-01-01 00:00:00"',
      'new Range("2024-01-01 00:00:00", "2025-01-01 00:00:00", true)',
      'new Range("2024-01-01 00:00:00", "2025-01-01 00:00:01", true)',
    ],
    ["binary", String.raw`"\e\x00\xFF"`, "new Uint8Array([27, 0, 255])", "new Uint8Array([27, 0])"],
    ["binary", String.raw`"\e\x00"`, "new Uint8Array([27, 0])", String.raw`"\\e"`],
    ["binary", String.raw`"\xC3\xA9"`, "new Uint8Array([195, 169])", "new Uint8Array([233])"],
    ["binary", '"aA"', '"aA"', '"Aa"'],
  ])("matches a %s default of %s", async (type, rails, port, other) => {
    const inTable = (ruby: string, ts: string) =>
      compare(
        `create_table("a", id: false) { |t| t.${type} "c", default: ${ruby} }`,
        `await ctx.createTable("a", { id: false }, (t) => { t.${type}("c", { default: ${ts} }); });`,
      );
    expect(open(await inTable(rails, port))).toEqual([]);
    expect(open(await inTable(rails, other))).toEqual([expect.stringMatching(/^a\.c: default: /)]);
  });

  it("reads a datetime of a schema older than 7.0 as having no precision", async () => {
    const rails = `create_table "a" do |t|
         t.datetime "x", precision: 6
         t.datetime "y"
       end`;
    const port = `await ctx.createTable("a", {}, (t) => {
         t.datetime("x");
         t.datetime("y");
       });`;
    const differs = ["a.y: precision: none → 6"];
    expect(open(await compare(rails, port, { ruby: RUBY.replace("8.0", "6.1") }))).toEqual(differs);
    const ruby = RUBY.replace("[8.0]", "");
    expect(open(await compare(rails, port, { ruby }))).toEqual([]);
    const lock = (version: string) =>
      writeFile(
        path.join(dir, "rails/Gemfile.lock"),
        `GEM\n  specs:\n    activerecord (${version})\n`,
      );
    await lock("6.1.7");
    expect(open(await compare(rails, port, { ruby }))).toEqual(differs);
    await lock("8.1.4");
    expect(open(await compare(rails, port, { ruby }))).toEqual([]);
  });

  it("gives timestamps a precision from 6.0 on, and a timestamp column none", async () => {
    const rails = `create_table("a") { |t| t.timestamps; t.timestamp "x" }`;
    const port = `await ctx.createTable("a", {}, (t) => { t.timestamps(); t.timestamp("x", { precision: null }); });`;
    const at = (version: string) =>
      compare(rails, port, { ruby: RUBY.replace("8.0", version) }).then(open);
    expect(await at("6.0")).toEqual([]);
    expect(await at("5.2")).toEqual([
      "a.created_at: precision: none → 6",
      "a.updated_at: precision: none → 6",
    ]);
  });

  it("keeps an option whose false or nil means something", async () => {
    const result = await compare(
      `create_table "a", id: :integer, default: nil do |t|
         t.integer "b_id"
         t.index ["b_id"], name: "i", enabled: false
         t.check_constraint "b_id > 0", validate: false
       end
       add_foreign_key "a", "b", validate: false`,
      `await ctx.createTable("a", { id: "integer" }, (t) => {
         t.integer("b_id");
         t.index(["b_id"], { name: "i" });
         t.checkConstraint("b_id > 0");
       });
       await ctx.addForeignKey("a", "b");`,
    );
    expect(open(result)).toEqual([
      "a.id: default: null → none",
      "a index (b_id): enabled: false → none",
      "a checkConstraint b_id > 0: validate: false → none",
      "a foreign key → b: validate: false → none",
    ]);
    const same = await compare(
      `create_table "a", id: :integer, default: nil`,
      `await ctx.createTable("a", { id: "integer", default: null }, (t) => {});`,
    );
    expect(open(same)).toEqual([]);
  });

  it("matches the dumper's spelling of a type and a foreign key's default column", async () => {
    const result = await compare(
      `create_table "a" do |t|
         t.bit_varying "x"
         t.column "y", "bit_varying"
         t.column "z", "enum('a_b')"
       end
       add_foreign_key "a", "books", column: "book_id"`,
      `await ctx.createTable("a", {}, (t) => {
         t.bitVarying("x");
         t.bitVarying("y");
         t.column("z", "enum('aB')");
       });
       await ctx.addForeignKey("a", "books");`,
    );
    expect(open(result)).toEqual([`a.z: type: "enum('a_b')" → "enum('aB')"`]);
  });

  it("lists a statement it cannot read", async () => {
    const result = await compare(`if ENV["X"]\n  enable_extension "x"\nend`, "");
    expect(open(result)).toEqual(['unread: if ENV["X"] enable_extension "x" end: missing']);
  });

  it("lists a column call whose arguments are arrays", async () => {
    const rails = `create_table "a", id: false do |t|
         t.string ["x", "y"]
         t.string []
         t.references ["o"]
         t.primary_key ["p"]
         t.foreign_key ["f"]
         t.index ["x", "y"]
       end`;
    const result = await compare(rails, `await ctx.createTable("a", { id: false }, (t) => {});`);
    expect(open(result)).toEqual([
      'a string ["x","y"]: missing',
      "a string []: missing",
      'a references ["o"]: missing',
      'a primaryKey ["p"]: missing',
      'a foreignKey ["f"]: missing',
      "a index (x, y): missing",
    ]);
  });

  it("compares the code of a column list or name it cannot read", async () => {
    const rails = `create_table "a", id: false do |t|
         t.index COLUMNS
         t.foreign_key TABLE
         t.references NAME
       end
       add_index "a", COLUMNS`;
    const port = `await ctx.createTable("a", { id: false }, (t) => {
         t.index(OTHER);
       });`;
    expect(open(await compare(rails, port))).toEqual([
      'a index {"$code":"COLUMNS"}: missing',
      'a foreignKey {"$code":"TABLE"}: missing',
      'a references {"$code":"NAME"}: missing',
      "addIndex a: missing",
    ]);
    const nested = `create_table(NAME) { |t| t.string ["x", "y"]; t.references ["o"] }
       change_table("b") { |t| t.string "x" }`;
    const changed = `await ctx.changeTable("b", (t) => { t.text("x"); });`;
    expect(open(await compare(nested, changed))).toEqual([
      'createTable {"$code":"NAME"}: missing',
      'createTable {"$code":"NAME"} string ["x","y"]: missing',
      'createTable {"$code":"NAME"} references ["o"]: missing',
      'changeTable b.x: type: "string" → "text"',
    ]);
  });

  it("does not read the port when the level is disabled or it has no schema", async () => {
    const rails = `create_table "a", force: :cascade`;
    const missing = ["version: missing", "a: missing", "a.id: missing"];
    const none = await compare(rails, null);
    expect(none.tsFile).toBeNull();
    expect(open(none)).toEqual(missing);
    const levels = resolveLevels({ schema: { disabled: { reason: "later" } } });
    expect(open(await compare(rails, "", { ts: "nothing(() => {", levels }))).toEqual(missing);
    const joined = await compare("create_join_table :books, :people", "", { levels });
    expect(joined.items.map((i) => i.name)).toEqual([
      "version",
      "books_people",
      "books_people.book_id",
      "books_people.person_id",
    ]);
    expect(await compare("", "", { ruby: "foo do", levels })).toBeUndefined();
  });

  it("fails on a file with no define block", async () => {
    await expect(compare("", "", { ts: "nothing(() => {" })).rejects.toThrow(
      "db/schema.ts has no Schema.define block",
    );
    await expect(compare("", "", { ruby: "foo do" })).rejects.toThrow(
      "db/schema.rb has no ActiveRecord::Schema.define block",
    );
  });

  it("applies the defaults Rails gives keys and references", async () => {
    const result = await compare(
      `create_table "a", id: false, primary_key: ["x", "y"] do |t|
         t.primary_key "id"
         t.references "owner", null: false, polymorphic: { null: true, limit: 9 }
         t.bigint "n", default: 9223372036854775807
       end
       create_table "b", primary_key: "code", id: :string, limit: 5
       add_foreign_key "a", "books", primary_key: ["x", "y"]
       create_table NAME`,
      `await ctx.createTable("a", {}, (t) => {
         t.string("owner_type", { null: false, limit: 9 });
         t.bigint("owner_id", { null: false });
         t.bigint("n", { default: 9223372036854775806 });
         t.index(["owner_type", "owner_id"], { name: "i" });
       });
       await ctx.createTable("b", { primaryKey: "code", id: { type: "string", limit: 5 } }, (t) => {});
       await ctx.addForeignKey("a", "books", { primaryKey: ["x", "y"], column: ["book_x", "book_y"] });`,
    );
    expect(open(result)).toEqual([
      'a.n: default: {"$code":"9223372036854775807"} → {"$code":"9223372036854775806"}',
      'createTable {"$code":"NAME"}: missing',
    ]);
    expect(result.extra).toEqual([]);
  });
});

describe.runIf(hasRuby)("readReadiness", () => {
  it("resolves associations, columns and enums", async () => {
    const { models } = await readinessOf({
      "rails/db/schema.rb": `ActiveRecord::Schema[8.1].define(version: 1) do
  create_table("rooms") { |t| t.string "name"; t.timestamps }
  create_table("people") { |t| t.string "email" }
end`,
      "rails/app/models/room.rb": `class Room < ActiveRecord::Base
  has_many :memberships
  has_many :members, through: :memberships, source: :person
  has_many :visitors, class_name: "Person"
  belongs_to :owner, class_name: "Person"
  belongs_to :subject, polymorphic: true
  enum :kind, %w[ open half-closed ].index_by(&:itself), prefix: true
  def a = [memberships.load_async, members.first.email.nope, visitors.reset_scope, owner.rooms.kind_open.load_async]
  def e = [name, name_changed?, saved_change_to_name?, created_at, kind_open?, kind_half_closed?, kind, membership_ids, build_owner.email]
  has_many :echoes, through: :owner, source: :echoes
  delegate :nickname, to: :owner, prefix: false
  def f = [subject.load_async, echoes.load_async, nickname, owner_nickname]
  def g = Room.kinds && owner.name
end`,
      "rails/app/models/membership.rb": model("Membership", "belongs_to :room; belongs_to :person"),
      "rails/app/models/person.rb":
        "class Person < ActiveRecord::Base\n  include Visits\n  belongs_to :room\n  has_many :echoes, through: :room, source: :echoes\nend",
      "rails/app/models/visits.rb":
        "module Visits\n  included { has_many :rooms }\n  def go = email && rooms.load_async\nend",
    });
    expect(named(models, "unported")).toEqual([
      "ActiveRecord::Associations::CollectionProxy#reset_scope: 1",
      "ActiveRecord::Relation#load_async: 3",
    ]);
    expect(named(models, "unresolved")).toEqual([
      "echoes.load_async: 1",
      "members.first.email.nope: 1",
      "subject.load_async: 1",
    ]);
    expect(named(models, "undefined")).toEqual(["Room.owner_nickname: 1", "owner.name: 1"]);
  });

  it("reads tables and associations with the app's acronyms", async () => {
    const { models } = await readinessOf({
      "rails/config/initializers/inflections.rb": `ActiveSupport::Inflector.inflections(:en) do |inflect|
  inflect.acronym "GraphQL"
  inflect.acronym "API"
end`,
      "rails/db/schema.rb": `ActiveRecord::Schema[8.1].define(version: 1) do
  create_table("graphql_tokens") { |t| t.string "secret" }
  create_table("admin_api_keys") { |t| t.string "digest" }
  create_table("graph_ql_schemas") { |t| t.string "body" }
end`,
      "rails/app/models/graphql_token.rb": model(
        "GraphQLToken",
        "belongs_to :api; def a = [secret, secret_changed?, api.graphql_tokens.load_async]",
      ),
      "rails/app/models/admin/api_key.rb": model("Admin::APIKey", "def a = [digest, nope]"),
      "rails/app/models/graphql_schema.rb": model("GraphQLSchema", "def a = body"),
      "rails/app/models/api.rb": model(
        "API",
        "has_many :graphql_tokens; def a = graphql_tokens.first.secret",
      ),
    });
    expect(named(models, "unported")).toEqual(["ActiveRecord::Relation#load_async: 1"]);
    expect(named(models, "unresolved")).toEqual([]);
    expect(named(models, "undefined")).toEqual(["Admin::APIKey.nope: 1", "GraphQLSchema.body: 1"]);
  });

  it("reads tables, associations and routes with the app's other inflections", async () => {
    const files = {
      "rails/config/initializers/inflections.rb": `ActiveSupport::Inflector.inflections(:en) do |inflect|
  inflect.irregular "cactus", "cacti"
  inflect.uncountable "garden"
  inflect.clear :uncountables
  inflect.clear "plurals"
  inflect.uncountable "metadata_cache", "police", %w[ pollen ]
  inflect.uncountable(*%w[ moss ])
  inflect.plural(/\\A(o)x_eye\\z/i, '\\1xen_eye')
  inflect.singular(/\\A(o)xen_eye\\z/i, '\\1x_eye')
  inflect.plural "police", "police_force"
  inflect.irregular name, "names"
  inflect.irregular GARDEN, "plots"
  inflect.plural(/garden$/, PLOTS)
  inflect.uncountable GARDEN
  %i[plurals humans].each { |scope| inflect.clear scope }
end
ActiveSupport::Inflector.inflections(:fr) { |inflect| inflect.uncountable "garden" }`,
      "rails/config/routes.rb":
        "Rails.application.routes.draw { resources :metadata_cache, :cacti }",
      "rails/db/schema.rb": `ActiveRecord::Schema[8.1].define(version: 1) do
  create_table("cacti") { |t| t.string "spine" }
  create_table("metadata_cache") { |t| t.string "digest" }
  create_table("admin_pollen") { |t| t.string "grain" }
  create_table("pollen") { |t| t.string "none" }
  create_table("moss") { |t| t.string "green" }
  create_table("oxen_eye") { |t| t.string "petal" }
  create_table("police_force") { |t| t.string "badge" }
  create_table("gardens") { |t| t.string "name" }
end`,
      "rails/app/models/cactus.rb": model("Cactus", "belongs_to :garden; def a = spine"),
      "rails/app/models/metadata_cache.rb": model("MetadataCache", "def a = digest"),
      "rails/app/models/admin/pollen.rb": model("Admin::Pollen", "def a = [grain, nope]"),
      "rails/app/models/moss.rb": model("Moss", "def a = green"),
      "rails/app/models/ox_eye.rb": model("OxEye", "def a = petal"),
      "rails/app/models/police.rb": model("Police", "def a = badge"),
      "rails/app/models/garden.rb": model(
        "Garden",
        "has_many :cacti; has_many :metadata_cache; has_many :oxen_eye; def a = [name, cactus_ids, cacti.first.spine, metadata_cache.first.digest, oxen_eye.first.petal]",
      ),
      "rails/app/controllers/cacti_controller.rb":
        "class CactiController < ActionController::Base\n  def a = [cactus_path, cacti_path, metadata_cache_path, metadata_cache_index_path, cactuses_path]\nend",
    };
    const { models, controllers } = await readinessOf(files);
    expect(named(models, "unresolved")).toEqual([]);
    expect(named(models, "undefined")).toEqual(["Admin::Pollen.nope: 1"]);
    expect(named(controllers, "undefined")).toEqual(["CactiController.cactuses_path: 1"]);
    expect([pluralize("cactus"), pluralize("moss")]).toEqual(["cactus", "mosses"]);
  });

  it("reads the backreferences of an inflection as Ruby does", async () => {
    const activeSupport = await loadActiveSupport();
    const pluralOf = (word: string, source: string, replacement: string) =>
      appInflector(activeSupport, [["plural", { $regexp: [source, "i"] }, replacement]]).pluralize(
        word,
      );
    expect(pluralOf("ox", "^(ox)$", "\\1\\2en")).toBe("oxen");
    expect(pluralOf("abcdefghijkl", "(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)(l)", "\\12")).toBe("a2");
    expect(pluralOf("ox", "x$", "\\&\\0$1\\\\")).toBe("oxx$1\\");
    expect(pluralOf("ox", "(?<end>x)$", "\\k<end>en")).toBe("oxen");
    expect(pluralOf("xy", "(?<a>x)(y)", "\\2|\\1")).toBe("|");
  });

  it("names a model's own table with the app's inflections in the models level", async () => {
    const table = (name: string, column: string) =>
      `create_table("${name}") { |t| t.string "${column}" }`;
    const port = (name: string) =>
      `export class ${name} extends Base { static { this.attribute("secretKey", "string"); } }`;
    const lines = captured();
    const files = {
      "rails/config/initializers/inflections.rb": `ActiveSupport::Inflector.inflections(:en) do |inflect|
  inflect.acronym "GraphQL"
  inflect.uncountable "moss"
end`,
      "rails/db/schema.rb": `ActiveRecord::Schema[8.1].define(version: 1) do
  ${table("graphql_tokens", "digest")}; ${table("moss", "digest")}; ${table("others", "secret_key")}
end`,
      "rails/app/models/graphql_token.rb": model("GraphQLToken", "attribute :secret_key, :string"),
      "rails/app/models/moss.rb": model("Moss", "attribute :secret_key, :string"),
      "rails/app/models/other.rb": model("Other", "attribute :secret_key, :string"),
      "port/app/models/graphql-token.ts": port("GraphQLToken"),
      "port/app/models/moss.ts": port("Moss"),
      "port/app/models/other.ts": port("Other"),
    };
    await withManifest(files, (app) => main(app, ["--json"]));
    const { items } = (JSON.parse(lines[0]) as Report).levels.models!;
    expect(items.map(({ name, status }) => [name, status])).toEqual([
      ["GraphQLToken attribute secret_key", "matched"],
      ["Moss attribute secret_key", "matched"],
      ["Other attribute secret_key", "missing"],
    ]);
  });

  it("resolves what an attachment or rich text macro defines", async () => {
    const { models } = await readinessOf({
      "rails/app/models/room.rb": `class Room < ActiveRecord::Base
  has_one_attached :avatar
  has_many_attached :photos do |attachable| attachable.variant(:thumb); end
  has_rich_text :body
  has_rich_text :secret, encrypted: true
  has_one_attached :badge
  def a = [avatar.attach(1), photos.attach(1), avatar_attachment.purge, avatar_blob.download, body.to_plain_text, secret.to_plain_text, rich_text_body.to_plain_text]
  def b = [photos_attachments.load_async, photos_attachments.first.purge, photos_blobs.load_async, photos_blobs.first.download, body?]
  def c = [Room.with_attached_avatar.load_async, Room.with_attached_photos.load_async, Room.with_rich_text_body.load_async, Room.with_rich_text_body_and_embeds.load_async]
  def d = [avatar?, with_attached_avatar]
  def badge = super.attach(1)
  def e = badge.attach(1)
  def f = [avatar.purge, avatar.download, avatar.key, avatar.filename, photos.load_async, photos.nope, body.body, body.nope]
end`,
      "rails/db/schema.rb": `ActiveRecord::Schema[8.1].define(version: 1) do
  create_table("active_storage_blobs") { |t| t.string "key"; t.string "filename" }
  create_table("action_text_rich_texts") { |t| t.text "body" }
end`,
    });
    expect(named(models, "unported")).toEqual([
      "ActionText::RichText#to_plain_text: 3",
      "ActiveRecord::Relation#load_async: 7",
      "ActiveStorage::Attached::Many#attach: 1",
      "ActiveStorage::Attached::One#attach: 1",
      "ActiveStorage::Attachment#purge: 3",
      "ActiveStorage::Blob#download: 3",
      "ActiveStorage::Blob#filename: 1",
    ]);
    expect(named(models, "undefined")).toEqual([
      "Room.avatar?: 1",
      "Room.with_attached_avatar: 1",
      "body.nope: 1",
      "photos.nope: 1",
    ]);
  });

  it("reads Rails' method over a column of a model the app reopens", async () => {
    const { models } = await readinessOf({
      "rails/app/models/blob.rb": "class ActiveStorage::Blob\n  def a = [filename, key]\nend",
      "rails/db/schema.rb": `ActiveRecord::Schema[8.1].define(version: 1) do
  create_table("active_storage_blobs") { |t| t.string "key"; t.string "filename" }
end`,
    });
    expect(named(models, "unported")).toEqual(["ActiveStorage::Blob#filename: 1"]);
    expect(named(models, "undefined")).toEqual([]);
  });

  it("honours enum's scopes and instance_methods options", async () => {
    const { models } = await readinessOf({
      "rails/app/models/room.rb": `class Room < ActiveRecord::Base
  enum :kind, %w[ open ], scopes: false
  enum :state, { busy: 0 }, instance_methods: false
  enum :mode, %w[ dim ], scopes: false, instance_methods: false
  enum :size, %w[ big ], scopes: true, instance_methods: true
  enum :tone, %w[ warm ], scopes: nil, instance_methods: nil
  def a = [kind, state, mode, open?, open!, big?, big!, Room.kinds, Room.states, Room.busy, Room.not_busy, Room.big]
  def b = [Room.open_room, Room.not_open, busy?, busy!, dim?, dim!, Room.dim, Room.not_dim, warm?, Room.warm]
end`,
    });
    const unknown =
      "Room.busy! Room.busy? Room.dim! Room.dim Room.dim? Room.not_dim Room.not_open Room.open_room Room.warm Room.warm?";
    expect(named(models, "undefined")).toEqual(unknown.split(" ").map((name) => `${name}: 1`));
  });

  it.each(["", "--disable-gems"])(
    "reads it as a block's parameter with RUBYOPT=%j",
    async (opt) => {
      const { RUBYOPT } = env;
      setEnv("RUBYOPT", opt);
      onTestFinished(() => setEnv("RUBYOPT", RUBYOPT));
      const { models } = await readinessOf({
        "rails/app/models/room.rb": `class Room < ActiveRecord::Base
  def a = [1].map { it.foo }
  def b = [1].map { x = it; x.foo }
  def c = [1].map { [2].map { it } }
  def d = [1].map { it "works" }
  def e = it
  def f = [1].map { it() }
end`,
      });
      expect(named(models, "unresolved")).toEqual(["it.foo: 1", "x.foo: 1"]);
      expect(named(models, "undefined")).toEqual(["Room.it: 3"]);
    },
  );

  it("gives a variable assigned once the type of its call", async () => {
    const { controllers } = await readinessOf({
      "rails/app/models/room.rb": model("Room", "has_many :messages"),
      "rails/app/models/message.rb": model("Message"),
      "rails/app/models/current.rb":
        "class Current < ActiveSupport::CurrentAttributes; def room = Room.first; end",
      "rails/app/controllers/rooms_controller.rb": `class RoomsController < ActionController::Base
  def show = (room = Room.first; room.messages.load_async; @room.messages.load_async)
  def current = Current.room.messages.load_async
  def twice = (room = Room.first; room = other if other; room.load_async)
  def parameter(room) = room.load_async
  def shadowed = Room.where(a: 1).each { |found| found.load_async }
  def later = found.messages.load_async
  def block = (item = Room.first; [1].each { |item| item.load_async })
  def many = (pair, item = 1, 2; pair = Room.first; pair.load_async)
  def loops = (a = b; b = a; a.load_async)
  private
    def keep = (kept = Room.first; @kept = kept)
    def show_kept = (kept = Message.where(a: 1); @kept.load_async)
    def set_room = @room = Room.find_by(id: params[:id])
    def found = @found ||= Room.first
    def other = nil
end`,
    });
    expect(named(controllers, "unported")).toEqual(["ActiveRecord::Relation#load_async: 4"]);
    expect(named(controllers, "unresolved").filter((n) => n.includes("load_async"))).toEqual([
      "@kept.load_async: 1",
      "a.load_async: 1",
      "found.load_async: 1",
      "item.load_async: 1",
      "pair.load_async: 1",
      "room.load_async: 2",
    ]);
  });

  const helpersOf = async (routes: string, names: string, inflections = "") => {
    const paths = names.replace(/\w+/g, "$&_path,");
    const { controllers } = await readinessOf({
      "rails/config/routes.rb": `Rails.application.routes.draw do\n${routes}\nend`,
      "rails/config/initializers/inflections.rb": inflections,
      "rails/app/controllers/rooms_controller.rb": `class RoomsController < ActionController::Base\n  def show = [${paths}]\nend`,
    });
    vi.restoreAllMocks();
    return controllers.undefined.map(({ name }) => /(\w+)_path/.exec(name)![1]).join(" ");
  };

  it("names a mounted app's helper as Rails does", async () => {
    const known =
      "sidekiq_web http_server2_go stats admin_sidekiq_web admin_jobs v1_sidekiq_web room_sidekiq_web queue_room jobs_rooms blank";
    const unknown = "blazer_engine blazer rack_app ap action_cable sidekiq hidden cable";
    const routes = `mount Sidekiq::Web => "/sidekiq"
  mount ::HTTPServer2Go, at: "/server"
  mount Blazer::Engine, at: "/stats", as: :stats
  mount Blazer::Engine => "/blazer"
  mount RACK_APP => "/rack"
  mount AP => "/ap"
  mount ActionCable.server => "/cable"
  mount Hidden => "/hidden", as: nil
  namespace(:blank) { mount Jobs, at: "/j", as: "" }
  namespace(:admin) { mount Sidekiq::Web => "/sidekiq"; mount Jobs, at: "/jobs", as: "jobs" }
  scope("/v1", as: :v1) { mount Sidekiq::Web => "/sidekiq" }
  resources(:rooms, only: []) { mount Sidekiq::Web => "/s"; mount Jobs, at: "/q", as: :queue, on: :member; mount Jobs, at: "/j", on: :collection }`;
    expect(await helpersOf(routes, `${known} ${unknown}`)).toBe(unknown);
  });

  it("names a mounted app's helper with the app's acronyms", async () => {
    const inflections = `ActiveSupport::Inflector.inflections(:en) do |inflect|
  inflect.acronym "GraphQL"
  inflect.acronym "API"
  inflect.acronym "Html"
  inflect.acronym "HTML"
end
ActiveSupport::Inflector.inflections(:fr) { |inflect| inflect.acronym "McDonald" }`;
    const routes = `mount GraphQLApp => "/graphql"; mount Admin::API => "/api"; mount MyHTMLGraphQL, at: "/m"
  mount RACK_APP => "/rack"; mount McDonaldApp => "/mc"`;
    const known = "graphql_app admin_api my_html_graphql mc_donald_app";
    const unknown = "graph_ql_app my_html_graph_ql rack_app mcdonald_app";
    expect(await helpersOf(routes, `${known} ${unknown}`, inflections)).toBe(unknown);
  });

  it("names the helpers of a nesting that mixes shallow: true and false", async () => {
    const routes = `resources(:as, shallow: true) { resources(:bs, shallow: false) { resources :cs, shallow: true } }
  resources(:ds, shallow: true) { resources(:es, shallow: false) { resources :fs } }`;
    const known = "b_cs new_b_c c a_bs new_a_b a_b d_e_fs d_e_f d_e";
    const unknown = "a_b_cs new_a_b_c b e_fs f e";
    expect(await helpersOf(routes, `${known} ${unknown}`)).toBe(unknown);
  });

  it("reads as: on a route as Rails does", async () => {
    const routes = `get "x", as: nil; get "y", as: "q-r"; get "z", as: "/s"; root to: "a#b", as: nil
  namespace(:a) { get "/", to: "a#b", as: nil }
  namespace(:b) { root to: "a#b", as: "h-i"; get "/", to: "a#b" }`;
    expect(await helpersOf(routes, "x y root a _s q_r s b_h_i b")).toBe("x y root a _s");
  });

  it("joins an empty as: or shallow_prefix: as Rails does", async () => {
    const shallow = "resources(:rs, shallow: true) { resources :ts }";
    const prefixed = `scope(as: :v1, shallow_prefix: "") { ${shallow} }`;
    expect(await helpersOf(prefixed, "_r_ts r t v1_rs new_v1_r _r _t r_ts")).toBe("_r _t r_ts");
    const nested = `scope(as: "") { scope(as: :a) { resources :ks } }; scope(as: :b) { scope(as: "") { resources :js } }`;
    expect(await helpersOf(nested, "_a_ks new__a_k b__js a_ks b_js")).toBe("a_ks b_js");
    const nil = `scope(as: :a) { scope(as: nil) { resources :ks } }; namespace(:b) { namespace(:c, as: nil) { resources :js } }; scope(as: :v1, shallow_prefix: nil) { ${shallow} }`;
    expect(await helpersOf(nil, "a__ks b__js v1_r v1_r_ts a_ks b_js r")).toBe("a_ks b_js r");
  });

  it("knows route helpers and what Rails holds", async () => {
    const known =
      "home rooms new_room preview_room_message clear_searches news_index info_admin_session join avatar health_check book_pages page move_page shelves_root x_admin_shelf y_admin_shelves admin_shelf_boxes admin_drawn new_admin_pen issue_closure outer_inner_deeps sec_lot low_cot beds";
    const unknown =
      "bed book_page closure destroy_page drawn edit_room new_bed root searches shelf_root";
    const paths = (names: string) => names.replace(/\w+/g, "$&_path,");
    const { controllers } = await readinessOf({
      "rails/config/routes.rb": `Rails.application.routes.draw do
  root "rooms#index", as: :home
  resources(:rooms, except: :edit) { scope(module: "rooms") { resources(:messages, only: :index) { get :preview, on: :member } } }
  resources(:searches, only: []) { collection { delete :clear } }; namespace(:admin) { resource(:session, only: :show) { get :info }; draw :pens }
  get "join/:code", to: "a#b", as: :join; get "health-check" => "a#c"; resources :news
  direct(:avatar) { |user| route_for :user, user }
  concern(:closable) { resource :closure }; resources :issues, concerns: :closable
  scope(only: :index) { resources :beds }; resources(:books, shallow: true) { resources(:pages) { member { delete :destroy; post :move } } }
  resources(:outers) { resources(:inners) { shallow { resources :deeps } } }
  namespace(:deep, shallow_prefix: :sec) { shallow { draw :lots } }; resources :cots, shallow: true, shallow_prefix: :low
  resources(:shelves) { root "a#d"; scope(as: :admin) { get :x, on: :member; get :y, on: :collection; resources :boxes } }
end`,
      "rails/config/routes/lots.rb": "resources :lots",
      "rails/config/routes/pens.rb": "resources :pens\nget :drawn",
      "rails/app/controllers/rooms_controller.rb": `class RoomsController < ActionController::Base
  def show = [${paths(known)}]
  def missing = [${paths(unknown)}]
  def held = [Rails.cache.write_multi({}), Rails.logger.info("a"), Rails.root.join("a").exist?, Rails.env.staging?, Rails.env.local?]
end`,
    });
    expect(named(controllers, "unported")).toEqual(["ActiveSupport::Cache::Store#write_multi: 1"]);
    expect(controllers.unresolved).toEqual([]);
    const found = controllers.undefined.map(({ name }) => /(\w+)_path/.exec(name)![1]);
    expect(found.sort().join(" ")).toBe(unknown);
    const names = {
      columns: {},
      routes: ["root", "[rooms]"],
      acronyms: [],
      inflector: UNINFLECTED,
    };
    const uninflected = new Resolver({}, {}, names);
    const type = { name: "ActionDispatch::Routing::UrlFor", side: "instance" } as const;
    expect(uninflected.find(type, "root_path")).toEqual({});
    expect(uninflected.find(type, "rooms_index_path")).toBeNull();
  });
});

describe.runIf(hasRuby)("plan", () => {
  it("puts what a node needs before it, and groups a cycle", () => {
    const needs: Record<string, string[]> = { a: ["b", "gone"], b: ["c"], c: ["b"], d: ["d"] };
    expect(portOrder([..."abcd"], (node) => needs[node]).join(" ")).toBe("b,c a d");
  });

  it("lists the stubs and the unported APIs of each step", async () => {
    const model = (name: string, body = "") => `class ${name} < ApplicationRecord; ${body}; end`;
    const rooms = "has_many :accesses; has_many :rooms, through: :accesses";
    const named = "include Named; def a = Book.where(a: 1).load_async";
    const lines = captured();
    const files = {
      "rails/app/models/application_record.rb": "class ApplicationRecord < ActiveRecord::Base; end",
      "rails/app/models/book.rb": model("Book", "belongs_to :author"),
      "rails/app/models/author.rb": model("Author", named),
      "rails/app/models/named.rb": "module Named\nend",
      "rails/app/models/user.rb": model("User", rooms),
      "rails/app/models/access.rb": model("Access", "belongs_to :user; belongs_to :room"),
      "rails/app/models/room.rb": model("Room"),
      "rails/test/models/book_test.rb": "class BookTest\n  test 'a' do\n  end\nend",
      "port/app/models/room.ts": "",
    };
    await withManifest(files, async (app) => {
      expect(await plan(app, [])).toBe(0);
      expect(lines).toEqual([
        "app port order: 7 models in 6 steps, against Rails v1",
        "   1. app/models/application_record.rb",
        "        write app/models/application-record.ts",
        "   2. app/models/room.rb",
        "        app/models/room.rb has its files",
        "   3. app/models/user.rb, app/models/access.rb: port together",
        "        write app/models/user.ts",
        "        write app/models/access.ts",
        "   4. app/models/named.rb",
        "        write app/models/named.ts",
        "   5. app/models/author.rb",
        "        write app/models/author.ts",
        "        unported ActiveRecord::Relation#load_async (r.rb:1): app/models/author.rb:1",
        "   6. app/models/book.rb",
        "        write app/models/book.ts",
        "        write test/models/book.test.ts",
      ]);
      await expect(plan(app, ["--al"])).rejects.toThrow("unknown argument --al");
      await expect(plan({ ...app, manifest: undefined }, [])).rejects.toThrow("no Rails manifest");
    });
  });

  it.runIf(existsSync(WRITEBOOK.rubyRoot))("orders writebook", async () => {
    const declared =
      "user<access book<access leaf<edit book<leaf user<session application_record<book leafable<page";
    await withManifest({}, async (app) => {
      const { steps } = await readPlan({ ...app, rubyRoot: WRITEBOOK.rubyRoot });
      const order = steps.flat().map((model) => path.basename(model.rubyFile, ".rb"));
      for (const [target, model] of declared.split(" ").map((pair) => pair.split("<"))) {
        expect(order.slice(0, order.indexOf(model)), model).toContain(target);
      }
    });
  });
});

it.runIf(existsSync(RAILS_MANIFEST))("ships the manifest of the vendored Rails", async () => {
  const shipped = JSON.parse(await readFile(RAILS_MANIFEST, "utf8")) as RailsManifest;
  const lock = await readFile(path.join(PACKAGE, "../../vendor/sources.lock.json"), "utf8");
  const { sources } = JSON.parse(lock) as { sources: { rails: { ref: string } } };
  expect(shipped.version).toBe(sources.rails.ref);
  expect(shipped.entities["ActiveRecord::QueryMethods"].instance.where[1]).toBe("ported");
});

const isBuilt = existsSync(path.join(PACKAGE, "../ruby-compat/dist/file.js"));
it.runIf(hasRuby && isBuilt)("runs installed, offline", { timeout: 60_000 }, async () => {
  const files = {
    "package.json": '{ "type": "module" }',
    "parity.config.ts": `export default { rails: { root: "rails" }, port: { root: "." } };`,
    "rails/app/models/post.rb": model("Post", "def a = Post.where(b: 1)"),
  };
  await withApp(files, {}, async (_, dir) => {
    const modules = path.join(dir, "node_modules");
    const installed = path.join(modules, "@blazetrails/app-parity");
    for (const part of ["bin", "lib", "package.json"]) {
      await cp(path.join(PACKAGE, part), path.join(installed, part), { recursive: true });
    }
    for (const name of ["@blazetrails/ruby-compat", "tsx", "typescript-5"]) {
      await symlink(path.join(PACKAGE, "node_modules", name), path.join(modules, name));
    }
    const entities = { "ActiveRecord::Base": entity("", { class: methods("-where") }) };
    const manifest = JSON.stringify({ version: "v0", entities });
    await write(installed, { "lib/rails-manifest.json": manifest });
    const run = (...args: string[]) => {
      const allowed = ["fs-read=*", "fs-write=*", "child-process", "worker", "addons"];
      const flags = ["--permission", ...allowed.map((name) => `--allow-${name}`)];
      const argv = [...flags, path.join(installed, "bin/trails-parity.js"), ...args];
      return spawnSync(process.execPath, argv, { cwd: dir, encoding: "utf8" });
    };
    const { stdout, stderr } = run("plan");
    expect(stdout, stderr).toContain("unported ActiveRecord::Base.where (r.rb:1)");
    expect(stdout).toContain("1 models in 1 steps, against Rails v0");
    expect(run("--readiness").stdout).toContain("readiness, against Rails v0:");
    expect(run("parity:api").stderr).toContain("unknown surface parity:api; known: api, tests,");
  });
});
