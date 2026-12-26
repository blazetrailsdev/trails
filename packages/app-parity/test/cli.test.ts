import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compareApp, extractRuby, main, type FileResult } from "../lib/app-compare.js";
import { ExtractCache, cacheFile } from "../lib/extract-cache.js";
import { resolveLevels, type LevelsConfig, type ResolvedLevels } from "../lib/levels.js";
import { compareSchema } from "../lib/schema.js";
import { findConfigFile, loadApp, resolveApp, type App } from "../lib/load-config.js";
import { buildReport, type LevelReport, type Report } from "../lib/report.js";
import { raiseFloors, type Floors } from "../lib/write-floors.js";

const PORT = path.join(import.meta.dirname, "fixtures/port");
const app = () => loadApp(path.join(PORT, "parity.config.ts"));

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

afterEach(() => vi.restoreAllMocks());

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
          "app models: 1/2 (50.0%), 1/1 files ported, 0 excluded",
          "  app/models/post.rb → app/models/post.ts: 1/2 macros",
          "      ~ Post has_many likes (app/models/post.rb:2) [by presence only: if]",
          '      - Post has_one cover (app/models/post.rb:3) [dependent: "destroy" → none]',
          "  app/models/post.ts: 1 item(s) with no Rails counterpart",
          "      + Post scope a",
        ]);
        await main(app, ["models", "--missing"]);
        expect(lines.splice(0).join("\n")).not.toContain("~");
        await main({ ...app, surfaces: ["api", "tests"] }, []);
        expect(lines).toContain("app models: 0/0 (n/a), 0/0 files ported, 0 excluded");
      });
    },
  );

  it.runIf(hasRuby)("folds a validated name unless it is a column of db/schema.rb", async () => {
    const lines = captured();
    const files = {
      "rails/db/schema.rb":
        'ActiveRecord::Schema[8.1].define do\n  create_table "posts" do |t|\n    t.string "first_name"\n  end\n  create_table "line_items"\n  create_table "public.tax_rates"\nend\n',
      "rails/app/models/post.rb":
        "class Post\n  validates :first_name, :terms_of_service, :line_items, :tax_rates\nend\n",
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
      "  deps: 5/8 (62.5%), 0 excluded",
      "port deps: 5/8 gems covered (2 ported, 1 framework, 2 not needed, 3 unported), 2 blocker(s), 1 drifted",
      "  blocker: billing 0.1.0 is not ported",
      "  blocker: widget 0.2.0 is not ported",
      "  unported: widget-core 0.1.0",
      expect.stringMatching(/^ {2}drift: nokogiri 1\.18\.2, .* as @blazetrails\/nokogiri$/),
      "  not needed: puma 7.2.2, web server (@blazetrails/rackup)",
    ]);
    await main(await app(), ["deps", "--json"]);
    const report = JSON.parse(lines.splice(0)[0]) as Report;
    expect(Object.keys(report.levels)).toEqual(["gems"]);
    expect(report.deps).toHaveLength(8);
    const exclude = [{ path: "Gemfile.lock", item: "billing", reason: "internal" }];
    await main({ ...(await app()), levels: resolveLevels({ gems: { exclude } }) }, ["deps"]);
    expect(lines.splice(0).slice(1, 4)).toEqual([
      "  deps: 5/7 (71.4%), 1 excluded",
      expect.stringMatching(/^port deps: 5\/7 .* 1 blocker\(s\), 1 drifted$/),
      "  blocker: widget 0.2.0 is not ported",
    ]);
    const levels = resolveLevels({ gems: { disabled: { reason: "later" } } });
    await main({ ...(await app()), levels }, ["deps"]);
    expect(lines).toEqual(["port surfaces:", "port gems: disabled (later), 0 excluded"]);
  });

  it.runIf(hasRuby)("reports the gems by default only when the config lists deps", async () => {
    const lines = captured();
    const surfaces = ["api", "tests", "deps"] as const;
    await main({ ...(await app()), surfaces }, []);
    expect(lines.splice(0)).toContainEqual(expect.stringContaining("port deps: 5/8"));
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
      "GEM\n  specs:\n    nope (1.0)\n    rails (8.0.1)\n\nDEPENDENCIES\n  nope\n",
    "port/app/models/post.ts": 'class Post { static { this.hasOne("a"); } c() {} }\n',
  };

  it.runIf(hasRuby)("checks a minimum and a floor of every surface", async () => {
    captured();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await withApp(POST, {}, async (app) => {
      const levels = resolveLevels({}, undefined, { deps: 60 });
      const floored = { ...app, levels, floors: { models: 60 } };
      expect(await main(app, ["--surface", "models", "--min-models", "51"])).toBe(1);
      expect(error).toHaveBeenLastCalledWith("app models parity 50.0% is below the floor of 51%");
      expect(await main(floored, ["models"])).toBe(1);
      expect(await main(floored, ["models", "--min-models", "50"])).toBe(0);
      expect(await main(floored, ["--surface", "deps"])).toBe(1);
      expect(error).toHaveBeenLastCalledWith("app gems parity 50.0% is below the floor of 60%");
      expect(await main(floored, ["--surface", "deps", "--min-deps", "50"])).toBe(0);
      await expect(main(app, ["--min-deps", "50"])).rejects.toThrow("the deps surface is not run");
      await expect(main(app, ["--surface"])).rejects.toThrow("unknown surface ; known: api");
    });
  });

  it.runIf(hasRuby)("raises the floors of the config and never lowers them", async () => {
    const lines = captured();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const config = (floors: string) =>
      `export default {\n  rails: { root: "rails" },${floors}\n};\n`;
    await withApp({ ...POST, "parity.config.ts": config("") }, {}, async (app, dir) => {
      const configFile = path.join(dir, "parity.config.ts");
      const run = async (floors: Floors, ...args: string[]) =>
        main({ ...app, configFile, floors }, ["--write-floors", ...args]);
      expect(await run({})).toBe(0);
      expect(lines.at(-1)).toBe("raised floors: api 100%, models 50%");
      const written = config("\n  floors: { api: 100, models: 50 },");
      expect(await readFile(configFile, "utf8")).toBe(written);
      expect(await run({ api: 100, models: 50 })).toBe(0);
      expect(lines.at(-1)).toBe("no floor to raise");
      await writeFile(configFile, config("\n  floors: { api: 70, models: 60 },"));
      expect(await run({ api: 70, models: 60 })).toBe(1);
      expect(await readFile(configFile, "utf8")).toBe(written.replace("50", "60"));
      await expect(run({}, "--json")).rejects.toThrow("run --write-floors without --json");
    });
  });

  it("edits the floors of a config as it is written", () => {
    const raise = (source: string) => raiseFloors(source, "p.ts", { api: 92.19, tests: 80 }).source;
    expect(raise("export default { floors: { api: 90 /* a */, } } satisfies C;")).toBe(
      "export default { floors: { api: 92.1, tests: 80 /* a */, } } satisfies C;",
    );
    expect(raise("export default defineParityConfig({ floors: {} });")).toBe(
      "export default defineParityConfig({ floors: { api: 92.1, tests: 80 } });",
    );
    expect(() => raise("export default load();")).toThrow("needs the config as a literal object");
    expect(() => raise("export default { floors: FLOORS };")).toThrow("needs floors as a literal");
    expect(() => raise("export default { floors: { api: F } };")).toThrow("floors.api as a number");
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
      expect(named("matched")).toHaveLength(21);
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
        "app views: 6/10 (60.0%), 6/10 files ported, 2 of the rest blocked, 0 excluded",
        "  templates: 4/7",
        "  app/components/nav_bar.html.erb → app/components/nav-bar.html.tse: 1/1",
        "  app/views/user_books/doc.pdf.xyz → (no TS file): 0/1",
        "      - doc.pdf.xyz (app/views/user_books/doc.pdf.xyz:1) [blocked: trails has no renderer for it]",
        "  app/views/user_books/feed.atom.builder → (no TS file): 0/1",
        "      - feed.atom.builder (app/views/user_books/feed.atom.builder:1)",
        "  app/views/user_books/index.json.jbuilder → app/views/user-books/index.json.ts: 1/1",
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
      expect(views).toMatchObject({ matched: 3, total: 9 });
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
        "  models: 6 calls to Rails, 2 to 2 unported APIs, 1 to names trails does not mirror, 2 on an unresolved receiver, 5 to an unknown method",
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
        "  views: 3 calls to Rails, 2 to 2 unported APIs, 0 to names trails does not mirror, 0 on an unresolved receiver, 0 to an unknown method",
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
      const [result] = await compareSchema(WRITEBOOK, await extractRuby(WRITEBOOK));
      expect(result).toMatchObject({ rubyFile: "db/schema.rb", tsFile: "db/schema.ts" });
      expect(result.items.length).toBeGreaterThan(100);
      expect(result.items.filter((i) => i.status !== "matched")).toEqual([]);
      expect(result.extra).toEqual([]);
    },
  );

  it.runIf(hasRuby)("names structure.sql as unsupported", async () => {
    const lines = captured();
    const dir = await mkdtemp(path.join(tmpdir(), "app-parity-"));
    try {
      await mkdir(path.join(dir, "db"));
      await writeFile(path.join(dir, "db/structure.sql"), "CREATE TABLE books (id bigint);\n");
      expect(await main({ ...(await app()), rubyRoot: dir }, ["schema", "--missing"])).toBe(0);
      expect(lines).toEqual([
        "port surfaces:",
        "  schema: 0/0 (n/a), 0 excluded",
        "port schema: schema surface unsupported (structure.sql)",
        "port overall: 0/0 (n/a), 0 excluded, strict n/a",
      ]);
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
