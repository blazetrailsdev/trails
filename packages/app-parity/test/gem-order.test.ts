import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { planGems, readGemOrder } from "../lib/gem-order.js";
import { resolveLevels, type LevelsConfig } from "../lib/levels.js";
import type { App } from "../lib/load-config.js";

const CAMPFIRE = path.join(import.meta.dirname, "../../../vendor/campfire/v1.5.13");
const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;

const LOCK = `PATH
  remote: engines/billing
  specs:
    billing (0.1.0)

GEM
  remote: https://rubygems.org/
  specs:
    acme (1.0.0)
      acme-core
    acme-core (1.1.0)
      acme-util
    acme-util (1.2.0-x86_64-linux)
      acme-core
    ghost-kit (3.0.0)
    idle (4.0.0)
      idle-core
    idle-core (4.1.0)
    rack (3.1.0)
    rubocop-acme (1.0.0)
      lint-core
    lint-core (1.0.0)
    skipped (5.0.0)

DEPENDENCIES
  acme
  rubocop-acme
  billing!
  ghost-kit
  idle
  rack
  skipped
`;

const GEMS = "rails/vendor/bundle/ruby/3.3.0/gems";

const FILES = {
  "rails.json": JSON.stringify({ version: "v1", entities: { "ActiveRecord::Base": {} } }),
  "rails/Gemfile.lock": LOCK,
  [`${GEMS}/acme-1.0.0/lib/acme.rb`]:
    "module Acme\n  class Client; def get = 1; end\n  module Model; def acts_as_acme = 1; def title = 1; class << self; def open_acme = 1; end; end\nend\nmodule Rack; end\nmodule ActiveRecord; end\nclass String; end",
  [`${GEMS}/acme-1.0.0/lib/generators/templates/a.rb`]: "class Post; end",
  [`${GEMS}/acme-core-1.1.0/lib/acme/core.rb`]: "module Acme; module Core; Pair = 1; end; end",
  [`${GEMS}/acme-util-1.2.0-x86_64-linux/lib/acme/util.rb`]: "module Acme::Util; end",
  [`${GEMS}/acme-util-1.2.0-x86_64-linux/lib/acme/util.so`]: "",
  [`${GEMS}/idle-4.0.0/lib/idle.rb`]: "module Idle; end\nclass Widget; end",
  "rails/engines/billing/billing.gemspec": "",
  "rails/engines/billing/app/models/billing/plan.rb": "class Billing::Plan; end",
  "rails/app/models/post.rb": [
    "class Post < Acme::Client",
    "  acts_as_acme",
    "  def a(b) = b.is_a?(Acme::Native) ? Acme::Core::Pair : String",
    "  def c = Rack::Utils.escape(ActiveRecord)",
    "  def f = open_acme",
    "  def d = Ghost::Kit.new(Billing::Plan, Billing::Plan)",
    "end",
  ].join("\n"),
  "rails/app/models/shop.rb":
    "module Shop\n  module Billing; class Plan; end; end\n  def e = Billing::Plan\nend",
  "rails/app/models/call.rb": "class Call < Acme::Base[1.0]; end",
  "rails/app/models/widget.rb": "class Widget; def g = Widget.new; end",
  "rails/lib/rails_ext/acme.rb": "module Acme; end",
  "rails/app/views/posts/show.html.erb": "<%= title %>\n<% acts_as_acme :a %>",
  "rails/config/initializers/acme.rb":
    "Rails.application.config.acme.key = 1\nRails.application.config.acme = 1\nmodule Acme; end",
  "rails/test/models/post_test.rb": "Idle.stop",
};

async function withApp(
  config: LevelsConfig,
  body: (app: App) => Promise<void>,
  files: Record<string, string> = FILES,
): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), "gem-order-"));
  try {
    for (const [file, source] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
      await writeFile(path.join(dir, file), source);
    }
    const roots = { rubyRoot: `${dir}/rails`, tsRoot: `${dir}/port` };
    const levels = resolveLevels(config);
    await body({ name: "app", ...roots, levels, manifest: `${dir}/rails.json` });
  } finally {
    await rm(dir, { recursive: true });
  }
}

describe.runIf(hasRuby)("plan gems", () => {
  afterEach(() => void vi.restoreAllMocks());

  it("orders the unported gems by what they need, then by call sites", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
    const exclude = [{ gem: "skipped", reason: "internal" }];
    await withApp({ gems: { exclude } }, async (app) => {
      expect(await planGems(app, [])).toBe(0);
      expect(lines).toEqual([
        "app gem order: 5 gems in 4 steps, 1 possibly unused",
        "   1. acme-core, acme-util: port together",
        "        acme-core 1.1.0 (no port): transitive, 1 call sites, 1 Ruby files, 0 defs",
        "          needs acme-util",
        "          models 1: app/models/post.rb:3",
        "        acme-util 1.2.0 (no port): transitive, 0 call sites, 1 Ruby files, 0 defs, native extension",
        "          needs acme-core",
        "   2. acme 1.0.0 (no port): 9 call sites, 1 Ruby files, 4 defs",
        "          needs acme-core",
        "          models 4: app/models/call.rb:1, app/models/post.rb:1, app/models/post.rb:2, app/models/post.rb:3",
        "          views 1: app/views/posts/show.html.erb:2",
        "          config 3: config/initializers/acme.rb:1, config/initializers/acme.rb:2, config/initializers/acme.rb:3",
        "          other 1: lib/rails_ext/acme.rb:1",
        "   3. billing 0.1.0 (no port): 1 call sites, 1 Ruby files, 0 defs",
        "          models 1: app/models/post.rb:6",
        "   4. ghost-kit 3.0.0 (no port): 1 call sites, source not found",
        "          models 1: app/models/post.rb:6",
        "  possibly unused:",
        "      idle 4.0.0 (no port): 0 call sites, 1 Ruby files, 0 defs",
        "          needs idle-core",
        "          tests 1",
        "  source not found: install the bundle, or pass --fetch to download the gems",
      ]);
      await expect(planGems(app, ["--al"])).rejects.toThrow("unknown argument --al");
      const unset = { ...app, manifest: undefined };
      await expect(planGems(unset, [])).rejects.toThrow("no Rails manifest");
    });
  });

  it("leaves out the files and gems the config excludes", async () => {
    const models = { exclude: [{ path: "app/models/**", reason: "later" }] };
    const exclude = [{ path: "Gemfile.lock", item: "acme", reason: "internal" }];
    await withApp({ models, gems: { exclude } }, async (app) => {
      const { steps, unused } = await readGemOrder(app);
      expect(steps).toEqual([]);
      expect(unused.map((row) => row.gem)).toEqual(["billing", "ghost-kit", "idle", "skipped"]);
    });
    await withApp({ gems: { disabled: { reason: "later" } } }, async (app) => {
      await expect(readGemOrder(app)).rejects.toThrow("the gems level is disabled");
    });
  });

  const sitesOf = async (
    gems: Record<string, string | null>,
    needs: Record<string, string>,
    ruby: Record<string, string>,
  ) => {
    const specs = Object.keys(gems).map(
      (gem) => `    ${gem} (1.0.0)\n${needs[gem] ? `      ${needs[gem]}\n` : ""}`,
    );
    const names = Object.keys(gems).map((gem) => `  ${gem}\n`);
    const sources = Object.entries(gems).flatMap(([gem, source]) =>
      source === null ? [] : [[`${GEMS}/${gem}-1.0.0/lib/${gem}.rb`, source]],
    );
    const none = { includes: [], extends: [], instance: {}, class: {}, included: {} };
    const ported = ["r.rb:1", "ported"];
    const entities = {
      "ActiveRecord::Base": { ...none, class: { all: ported, where: ported } },
      "ActiveRecord::Relation": none,
    };
    const files = {
      "rails.json": JSON.stringify({ version: "v1", entities }),
      "rails/Gemfile.lock": `GEM\n  specs:\n${specs.join("")}\nDEPENDENCIES\n${names.join("")}`,
      ...(Object.fromEntries(sources) as Record<string, string>),
      ...ruby,
    };
    let found: Record<string, number> = {};
    await withApp(
      {},
      async (app) => {
        const { steps } = await readGemOrder(app);
        found = Object.fromEntries(steps.flat().map(({ gem, count }) => [gem, count]));
      },
      files,
    );
    return found;
  };

  it("counts a constant that gems share for the gem named for its root", async () => {
    const counts = await sitesOf(
      {
        parade: null,
        "parade-net": "module Parade; module Net; end; end",
        "parade-retry": "module Parade; module Retry; class Middleware; end; end; end",
        typhoon: "module Parade; end\nmodule Typhoon; end",
        ...{ one: "module Orphan; end", two: "module Orphan; end" },
      },
      { parade: "parade-net" },
      { "rails/lib/a.rb": "Parade.get\nParade::Retry::Middleware\nOrphan.go" },
    );
    expect(counts).toEqual({ "parade-net": 0, parade: 1, "parade-retry": 1, one: 1, two: 1 });
  });

  it("counts the methods a gem adds to models and relations", async () => {
    const counts = await sitesOf(
      {
        bulky: "class ActiveRecord::Base; class << self; def bulk = 1; alias import bulk; end; end",
        unity: "module Unity; def union(other) = 1; end",
        other: "module Other; def sweep = 1; end",
      },
      {},
      {
        "rails/app/models/application_record.rb":
          "class ApplicationRecord < ActiveRecord::Base; end",
        "rails/app/models/book.rb": "class Book < ApplicationRecord; end",
        "rails/lib/a.rb":
          "Book.import([1])\nBook.all.union(other)\nBook.new.union(1)\nthing.sweep\nthing.import",
      },
    );
    expect(counts).toEqual({ unity: 2, bulky: 1 });
  });

  it("reads git gems and Ruby's default gems, and downloads a missing one", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
    const files = {
      "rails.json": JSON.stringify({
        version: "v1",
        entities: { "I18n::Railtie": {} },
        gems: { i18n: { total: 2, missing: 1, excluded: [] } },
      }),
      [`${GEMS}/i18n-1.14.8/lib/i18n.rb`]: "module I18n; end",
      [`${GEMS}/rails-i18n-8.1.0/lib/rails_i18n.rb`]: "module I18n; end",
      "server/far.gemspec":
        'Gem::Specification.new("far", "1.0.0") { |s| s.summary = "far"; s.authors = ["a"]; s.files = ["lib/far.rb"] }',
      "server/lib/far.rb": "module Far; def self.go = 1; end",
      "rails/vendor/bundle/ruby/3.3.0/bundler/gems/near-0123456789ab/near.gemspec": "",
      "rails/vendor/bundle/ruby/3.3.0/bundler/gems/near-0123456789ab/lib/near.rb":
        "module Near; end",
      [`${GEMS}/prime-98.0.0/exe/prime`]: "",
      [`${GEMS}/stringio-99.0.0/lib/stringio.rb`]: "class StringIO; end\nclass Object; end",
      "rails/lib/a.rb":
        "Far.go\nNear.go\nStringIO.open(Object)\nStringIO::MAX_LENGTH\nPrime.first\nI18n.t(:a)",
    };
    await withApp(
      {},
      async (app) => {
        const server = path.join(app.rubyRoot, "../server");
        const built = spawnSync("ruby", ["-S", "gem", "build", "far.gemspec"], { cwd: server });
        expect(built.status, String(built.stderr)).toBe(0);
        await mkdir(path.join(server, "gems"));
        await rename(path.join(server, "far-1.0.0.gem"), path.join(server, "gems/far-1.0.0.gem"));
        const git = `GIT\n  remote: https://github.com/a/near.git\n  revision: 0123456789abcdef\n  specs:\n    near (1.0.0)\n`;
        const gem = `GEM\n  remote: file://${server}/\n  specs:\n    far (1.0.0)\n    gone (1.0.0)\n    i18n (1.14.8)\n    prime (98.0.0)\n    rails-i18n (8.1.0)\n    stringio (99.0.0)\n`;
        const lock = `${git}\n${gem}\nDEPENDENCIES\n  far\n  gone\n  i18n\n  prime\n  rails-i18n\n  stringio\n  near!\n`;
        await writeFile(path.join(app.rubyRoot, "Gemfile.lock"), lock);
        await planGems(app, ["--fetch"]);
      },
      files,
    );
    expect(lines).toEqual([
      "app gem order: 5 gems in 5 steps, 1 possibly unused",
      "   1. stringio 99.0.0 (no port): 2 call sites, 1 Ruby files, 0 defs",
      "          other 2: lib/a.rb:3, lib/a.rb:4",
      "   2. far 1.0.0 (no port): 1 call sites, 1 Ruby files, 1 defs",
      "          other 1: lib/a.rb:1",
      "   3. i18n 1.14.8 (partial): 1 of 2 methods missing, 1 call sites, 1 Ruby files, 0 defs",
      "          other 1: lib/a.rb:6",
      "   4. near 1.0.0 (no port): 1 call sites, 1 Ruby files, 0 defs",
      "          other 1: lib/a.rb:2",
      "   5. prime 98.0.0 (no port): 1 call sites, source not found",
      "          other 1: lib/a.rb:5",
      "  possibly unused:",
      "      gone 1.0.0 (no port): 0 call sites, source not found",
      "  source not found: it could not be downloaded, or is a git or path gem that is not installed",
    ]);
  });

  it.runIf(existsSync(CAMPFIRE))("finds no gem left to port in Campfire", async () => {
    await withApp({}, async (app) => {
      const { steps, unused } = await readGemOrder({ ...app, rubyRoot: CAMPFIRE });
      expect(steps).toEqual([]);
      expect(unused).toEqual([]);
    });
  });
});
