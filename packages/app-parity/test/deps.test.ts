import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  classifyGems,
  compareGems,
  gemItems,
  loadGemRegistry,
  parseLockfile,
  readGemOwners,
  reportGems,
} from "../lib/deps.js";
import { resolveLevels } from "../lib/levels.js";
import { buildReport } from "../lib/report.js";

const ROOT = path.join(import.meta.dirname, "../../..");
const RAILS = path.join(import.meta.dirname, "fixtures/rails");
const CAMPFIRE = path.join(ROOT, "vendor/campfire/v1.5.13");
const WRITEBOOK = path.join(ROOT, "vendor/writebook/v1.2.9");

describe("deps", () => {
  it("reads GIT, PATH and GEM specs once per gem, and the direct dependencies", async () => {
    const { gems, direct } = parseLockfile(
      await readFile(path.join(RAILS, "Gemfile.lock"), "utf8"),
    );
    expect([...direct]).toEqual(["billing", "nokogiri", "puma", "rails", "widget"]);
    expect(Object.fromEntries(gems)).toMatchObject({
      billing: { version: "0.1.0", requires: [], type: "PATH", remotes: ["engines/billing"] },
      nokogiri: { version: "1.18.2", requires: ["racc"] },
      widget: {
        version: "0.2.0",
        requires: ["widget-core"],
        type: "GIT",
        remotes: ["https://github.com/example/widget.git"],
        revision: "59e278c01a537755f22791429051891949231ead",
      },
    });
    expect(gems.size).toBe(8);
  });

  it("classifies every gem, the direct ones first", async () => {
    const rows = await compareGems(RAILS);
    expect(rows.map((r) => [r.gem, r.direct, r.status])).toEqual([
      ["billing", true, "no port"],
      ["nokogiri", true, "ported"],
      ["puma", true, "not-needed"],
      ["rails", true, "framework"],
      ["widget", true, "no port"],
      ["nio4r", false, "not-needed"],
      ["racc", false, "ported"],
      ["widget-core", false, "no port"],
    ]);
  });

  it("reports drift on a major or minor difference only", () => {
    const drift = (locked: string, version: string | null) =>
      classifyGems(parseLockfile(`GEM\n  specs:\n    a (${locked})\n\nDEPENDENCIES\n  a\n`), {
        ported: { a: { package: "@blazetrails/a", version } },
        notNeeded: {},
      })[0].drift;
    expect(drift("1.2.3", "1.2.9")).toBe(false);
    expect(drift("1.3.0", "1.2.9")).toBe(true);
    expect(drift("2.2.3", "1.2.3")).toBe(true);
    expect(drift("1.2.3", null)).toBe(false);
  });

  it("lists the gems to upgrade before the port, apart from the newer ones", async () => {
    const lock = `GEM\n  specs:\n    bcrypt (0.1.0)\n    nokogiri (99.0)\n    racc (0.2.0)
    rails (8.1.0)\n\nDEPENDENCIES\n  bcrypt\n  nokogiri\n`;
    const rows = classifyGems(parseLockfile(lock), await loadGemRegistry());
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const report = buildReport("app", resolveLevels({}), ["deps"], [gemItems(rows)]).levels.gems!;
    reportGems("app", rows, report, false);
    const lines = log.mock.calls.map(([line]) => line as string);
    log.mockRestore();
    expect(lines.slice(-5)).toEqual([
      "  upgrade in the Rails app before the port:",
      expect.stringMatching(/^ {6}bcrypt 0\.1\.0, trails ports 3\.[\d.]+$/),
      expect.stringMatching(/^ {6}racc 0\.2\.0, trails ports 1\.[\d.]+, transitive$/),
      "  newer in the Rails app than in trails, so no upgrade helps:",
      expect.stringMatching(/^ {6}nokogiri 99\.0, trails ports 1\.[\d.]+$/),
    ]);
  });

  it("scores each gem of a shared package by its own methods", async () => {
    const lock = "DEPENDENCIES\n  rails-dom-testing\n  oauth2\n  snaky_hash\n  auth-sanitizer\n";
    const scores = {
      "@blazetrails/oauth2": { total: 9, missing: 1, excluded: [] },
      oauth2: { total: 7, missing: 1, excluded: [] },
      snaky_hash: { total: 2, missing: 0, excluded: [] },
    };
    const rows = classifyGems(parseLockfile(lock), await loadGemRegistry(), scores);
    expect(rows.map(({ gem, status, score }) => [gem, status, score?.total])).toEqual([
      ["auth-sanitizer", "ported", undefined],
      ["oauth2", "partial", 7],
      ["rails-dom-testing", "ported", undefined],
      ["snaky_hash", "ported", 2],
    ]);
  });

  it("covers Ruby's own libraries, websockets and native build tools", async () => {
    const gems = "base64 json rake-compiler-dock rb_sys websocket-driver websocket-extensions";
    const direct = new Set(gems.split(" "));
    const rows = classifyGems({ gems: new Map(), direct }, await loadGemRegistry());
    expect(rows.map(({ gem, status }) => [gem, status])).toEqual(
      gems.split(" ").map((gem) => [gem, "not-needed"]),
    );
  });

  it("keeps a direct dependency the lockfile resolved no spec for", () => {
    const lockfile = parseLockfile("DEPENDENCIES\n  toString\n");
    expect(classifyGems(lockfile, { ported: {}, notNeeded: {} })).toMatchObject([
      { gem: "toString", version: null, direct: true, status: "no port" },
    ]);
  });

  it("reads package scores, local packages and excluded gems", async () => {
    const excluded = [{ file: "xml/sax.rb", reason: "no SAX" }];
    const scores = {
      nokogiri: { total: 10, missing: 2, excluded },
      racc: { total: 5, missing: 0, excluded },
    };
    const exclude = ["billing", "racc"].map((gem) => ({ gem, reason: "internal" }));
    const levels = resolveLevels({ gems: { localPackages: { widget: "deps" }, exclude } });
    const app = { tsRoot: path.join(ROOT, "packages"), levels };
    await expect(compareGems(RAILS, app)).rejects.toThrow("maps widget to deps, which has no");
    app.levels.gems.localPackages = { widget: "rack" };
    await expect(compareGems(RAILS, app)).rejects.toThrow("widget to rack, whose package.json");
    const temp = await mkdtemp(path.join(tmpdir(), "deps-"));
    app.tsRoot = temp;
    const { gems } = parseLockfile(await readFile(path.join(RAILS, "Gemfile.lock"), "utf8"));
    const mirrorAt = async (ref: string) => {
      await mkdir(path.join(temp, "rack"), { recursive: true });
      const manifest = JSON.stringify({ name: "widget", mirrors: [{ source: "widget", ref }] });
      await writeFile(path.join(temp, "rack/package.json"), manifest);
      const widget = (await compareGems(RAILS, app)).find((r) => r.gem === "widget")!;
      return [widget.portedVersion, widget.drift];
    };
    expect(await mirrorAt("v0.1.0")).toEqual(["0.1.0", true]);
    expect(await mirrorAt(gems.get("widget")!.revision!)).toEqual(["0.2.0", false]);
    const rows = await compareGems(RAILS, app, { gems: scores });
    const billing = resolveLevels({ gems: { localPackages: { billing: "rack" } } });
    const [local] = await compareGems(RAILS, { tsRoot: temp, levels: billing });
    expect(local).toMatchObject({ gem: "billing", status: "ported (local)", drift: false });
    await rm(temp, { recursive: true });
    const status = Object.fromEntries(rows.map((r) => [r.gem, r.status]));
    expect(status).toMatchObject({
      billing: "not-needed",
      nokogiri: "partial",
      racc: "not-needed",
    });
    expect(status).toMatchObject({ widget: "ported (local)", "widget-core": "not-needed" });
    const report = buildReport("app", levels, ["deps"], [gemItems(rows)]).levels.gems!;
    expect(report).toMatchObject({ matched: 3, total: 4, excluded: 2, unused: [] });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    reportGems("app", rows, report, true);
    const lines = log.mock.calls.map(([line]) => line as string);
    log.mockRestore();
    expect(lines).toContain("  not-needed: billing 0.1.0, internal, excluded");
    expect(lines).toContain("  not-needed: racc 1.8.1, internal, transitive, excluded");
    expect(lines[2]).toContain("partial: nokogiri 1.18.2, @blazetrails/nokogiri, 2 of 10 methods");
    expect(lines[3]).toBe("      excluded by design: xml/sax.rb (no SAX)");
  });

  it("fails without a Gemfile.lock", async () => {
    await expect(compareGems(import.meta.dirname)).rejects.toThrow("the deps surface needs");
  });

  it("has no blocker for any gem `rails new` can add but trilogy", async () => {
    const gems =
      "bcrypt bootsnap brakeman bundler-audit capybara cssbundling-rails dartsass-rails debug image_processing importmap-rails jbuilder jsbundling-rails kamal mysql2 pg propshaft puma rack-cors rails redis rubocop-rails-omakase selenium-webdriver solid_cable solid_cache solid_queue sqlite3 stimulus-rails tailwindcss-rails thruster turbo-rails tzinfo-data web-console".split(
        " ",
      );
    const rows = classifyGems({ gems: new Map(), direct: new Set(gems) }, await loadGemRegistry());
    expect(rows.filter((r) => r.status === "no port")).toEqual([]);
  });

  it("has a current gem registry", () => {
    execFileSync("node", [path.join(ROOT, "scripts/gem-registry.mjs"), "--check"]);
  });

  it("covers service clients and development tools, but no gem that hooks into Rails", async () => {
    const needed = ["aws-sdk-rails", "opentelemetry-instrumentation-rails"];
    const gems = [
      "aws-sdk-s3",
      "faraday-retry",
      "opentelemetry-sdk",
      "slack-notifier",
      "twilio-ruby",
    ];
    const registry = await loadGemRegistry();
    const direct = new Set([...needed, ...gems]);
    const rows = classifyGems({ gems: new Map(), direct }, registry);
    const noPort = rows.filter((r) => r.status === "no port").map((r) => r.gem);
    expect(noPort.sort()).toEqual(needed);
    const spec = { version: "1.0", requires: [], type: "GEM" as const, remotes: [] };
    const transitive = new Map([["opentelemetry-common", spec]]);
    const [row] = classifyGems({ gems: transitive, direct: new Set() }, registry);
    expect(row).toMatchObject({ direct: false });
    expect(gemItems([row]).items).toEqual([]);
  });

  it("credits the root a family shares to its covered gem", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "app-parity-deps-"));
    const lock = `GEM
  remote: https://rubygems.org/
  specs:
    aws-eventstream (1.3.0)
    aws-partitions (1.1000.0)
    aws-sdk-core (3.211.0)
      aws-eventstream (~> 1, >= 1.3.0)
      aws-partitions (~> 1, >= 1.992.0)
      aws-sigv4 (~> 1.9)
      jmespath (~> 1, >= 1.6.1)
    aws-sdk-kms (1.95.0)
      aws-sdk-core (~> 3, >= 3.210.0)
      aws-sigv4 (~> 1.5)
    aws-sdk-s3 (1.169.0)
      aws-sdk-core (~> 3, >= 3.210.0)
      aws-sdk-kms (~> 1)
      aws-sigv4 (~> 1.5)
    aws-sigv4 (1.10.1)
      aws-eventstream (~> 1, >= 1.0.2)
    jmespath (1.6.2)
    opentelemetry-api (1.4.0)
    opentelemetry-instrumentation-rails (0.33.0)
      opentelemetry-api (~> 1.0)
    opentelemetry-sdk (1.5.0)
      opentelemetry-api (~> 1.1)

DEPENDENCIES
  aws-sdk-s3
  opentelemetry-instrumentation-rails
  opentelemetry-sdk
`;
    try {
      await writeFile(path.join(dir, "Gemfile.lock"), lock);
      const ownerOf = await readGemOwners(dir, resolveLevels());
      for (const name of ["Aws::S3::Client", "Aws::Errors", "OpenTelemetry"]) {
        expect([name, ownerOf(name)?.isCovered]).toEqual([name, true]);
      }
      expect(ownerOf("OpenTelemetry::Instrumentation::Rails")).toEqual({
        gem: "opentelemetry-instrumentation-rails",
        isCovered: false,
      });
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it("names a gem once, and only packages that exist", async () => {
    const { ported, notNeeded } = await loadGemRegistry();
    expect(Object.keys(notNeeded).filter((gem) => Object.hasOwn(ported, gem))).toEqual([]);
    const packages = (await readdir(path.join(ROOT, "packages"))).map((p) => `@blazetrails/${p}`);
    const used = Object.values(notNeeded).flatMap((gem) =>
      gem?.use?.startsWith("@blazetrails/") ? [gem.use] : [],
    );
    expect(used.filter((name) => !packages.includes(name))).toEqual([]);
  });

  it.runIf(existsSync(CAMPFIRE))("covers Campfire's lockfile", async () => {
    const rows = await compareGems(CAMPFIRE);
    const status = Object.fromEntries(rows.map((r) => [r.gem, r.status]));
    const ported =
      "addressable geared_pagination jwt web-push rails_autolink useragent platform_agent surfguard lexxy rqrcode jbuilder kredis";
    for (const gem of ported.split(" ")) {
      expect([gem, status[gem]]).toEqual([gem, "ported"]);
    }
    expect(rows.filter((r) => r.status === "no port")).toEqual([]);
    expect(rows.filter((r) => r.unpublished).map((r) => r.gem)).toEqual([
      "kredis",
      "platform_agent",
      "surfguard",
    ]);
  });

  it.runIf(existsSync(WRITEBOOK))("covers Writebook's lockfile", async () => {
    const rows = await compareGems(WRITEBOOK);
    expect(rows.filter((r) => r.direct && r.status === "no port")).toEqual([]);
    expect(rows.find((r) => r.gem === "rails")).toMatchObject({ status: "framework", drift: true });
  });
});
