import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../lib/app-compare.js";
import { GATES_NOT_RUN, gem } from "../lib/gem-compare.js";
import { loadApp } from "../lib/load-config.js";

const ROOT = path.join(import.meta.dirname, "../../..");
const CHRONIC = path.join(ROOT, "vendor/chronic/v0.10.2");
const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;
const NOT_RUN = `  not run: ${GATES_NOT_RUN.join(", ")}`;

const mirror = { source: "far", ref: "1.0.0", sha: "abc" };
const packageJson = (more = {}) =>
  JSON.stringify({ name: "far", mirrors: [{ ...mirror, ...more }] });

const config = (more = {}, dir = "packages/far/") => {
  const unit = { tsRoot: `${dir}lib`, testRoot: `${dir}test/`, rubyRoot: "vendor/far/1.0.0/lib" };
  const sources = [{ name: "far", version: "1.0.0" }];
  return `export default ${JSON.stringify({ sources, units: [unit], ...more })};\n`;
};

const FAR = {
  "vendor/far/1.0.0/lib/far.rb": "module Far; def self.go = 1; end",
  "vendor/far/1.0.0/lib/far/car.rb":
    "class Far::Car\n  def drive = 1\n  def fast? = 1\n  def stop! = 1\nend",
  "vendor/far/1.0.0/lib/far/templates/seat.rb": "class Far::Seat; def sit = 1; end",
  "vendor/far/1.0.0/lib/far/van.rb": "class Far::Van; def load = 1; end",
  "vendor/far/1.0.0/lib/generators/far/templates/post.rb": "class Post; def a = 1; end",
  "vendor/far/1.0.0/app/controllers/cars_controller.rb":
    "class CarsController < Base\n  before_action :find\n  def index = 1\nend",
  "vendor/far/1.0.0/test/car_test.rb":
    "class CarTest < Test\n  def test_drives; end\n  def test_stops; end\nend",
  "packages/far/package.json": packageJson(),
  "packages/far/lib/far.ts": "export function go() {}",
  "packages/far/lib/far/car.ts": "export class Car { drive() {} isFast() {} }",
  "packages/far/app/controllers/cars-controller.ts": "export class CarsController { index() {} }",
  "packages/far/test/car.test.ts": 'it("drives", () => {});\nit.skip("stops", () => {});\n',
};

let dir: string, lines: string[], errors: string[];

const at = (file: string): string => path.join(dir, file);

async function write(files: Record<string, string>): Promise<void> {
  for (const [file, source] of Object.entries(files)) {
    await mkdir(path.dirname(at(file)), { recursive: true });
    await writeFile(at(file), source);
  }
}

describe.runIf(hasRuby)("gem", () => {
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "gem-compare-"));
    [lines, errors] = [[], []];
    vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
    vi.spyOn(console, "error").mockImplementation((line: string) => void errors.push(line));
    await write({ "package.json": '{ "type": "module" }', ...FAR });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true });
  });

  it("scores methods and tests per file, and names the gates it does not run", async () => {
    await write({ "packages/far/parity.config.ts": config() });
    expect(await gem([at("packages/far"), "--missing"])).toBe(0);
    expect(lines).toEqual([
      "far 1.0.0 api: 4/7 (57.1%), 3/5 files ported, 0 excluded",
      "  lib/far/car.rb → lib/far/car.ts: 2/3",
      "      - Far::Car#stop! (lib/far/car.rb:4)",
      "  lib/far/templates/seat.rb → (no TS file): 0/1",
      "      - Far::Seat#sit (lib/far/templates/seat.rb:1)",
      "  lib/far/van.rb → (no TS file): 0/1",
      "      - Far::Van#load (lib/far/van.rb:1)",
      "far 1.0.0 tests: 1/2 (50.0%), 1/1 files ported, 1 of the rest skipped, 0 excluded",
      "  test/car_test.rb → test/car.test.ts: 1/2",
      "      - stops (test/car_test.rb:3) [skipped]",
      NOT_RUN,
    ]);
  });

  it("writes JSON with the gem, version, sha and scores", async () => {
    await write({ "packages/far/parity.config.ts": config({ floors: { api: 100 } }) });
    expect(await gem(["--json", `${at("packages/far")}/`])).toBe(0);
    const report = JSON.parse(lines[0]) as { files: unknown[] };
    expect(report).toMatchObject({
      ...{ schemaVersion: 1, gem: "far", version: "1.0.0", sha: "abc" },
      scores: { api: { matched: 4, total: 7 }, tests: { matched: 1, total: 2, score: 50 } },
      gatesNotRun: GATES_NOT_RUN,
    });
    expect(report.files).toHaveLength(6);
    expect(report.files.at(-1)).toEqual({
      ...{ surface: "tests", rubyFile: "test/car_test.rb", tsFile: "test/car.test.ts" },
      ...{ matched: 1, total: 2, extra: [] },
      missing: [{ name: "stops", line: 3, status: "skipped" }],
    });
  });

  it("fails below a floor, and only ever raises it", async () => {
    await write({ "packages/far/parity.config.ts": config({ floors: { api: 70, tests: 10 } }) });
    expect(await gem([at("packages/far"), "--write-floors"])).toBe(1);
    expect(errors).toEqual(["far 1.0.0 api parity 57.1% is below the floor of 70%"]);
    expect(lines.at(-1)).toBe("raised floors: tests 50%");
    const written = await readFile(at("packages/far/parity.config.ts"), "utf8");
    expect(written).toContain('"floors":{"api":70,"tests":50}');
  });

  it("scores a package that is its own repository", async () => {
    for (const part of ["app", "lib", "test", "package.json"]) {
      await cp(at(`packages/far/${part}`), at(part), { recursive: true });
    }
    await write({ "parity.config.ts": config({}, "") });
    expect(await gem([dir])).toBe(0);
    expect(lines[0]).toContain("far 1.0.0 api: 4/7");
  });

  it("names what it cannot score", async () => {
    const pkg = "packages/far";
    await expect(gem([])).rejects.toThrow("usage: trails-parity gem <dir>");
    await expect(gem([at(pkg), "--level"])).rejects.toThrow("usage: trails-parity gem <dir>");
    await expect(gem([at(pkg), "--json", "--write-floors"])).rejects.toThrow("checks no floor");
    await expect(gem([at(pkg)])).rejects.toThrow("parity.config.ts does not exist");
    const refused = async (name: string, more: object, message: string, own?: string) => {
      await cp(at(pkg), at(`${name}/${pkg}`), { recursive: true });
      await write({ [`${name}/${pkg}/parity.config.ts`]: config(more, own) });
      await expect(gem([at(`${name}/${pkg}`)])).rejects.toThrow(message);
    };
    await refused("a", { units: [] }, "needs one source, and one unit");
    await refused("b", {}, "tsRoot packages/near/lib is not in", "packages/near/");
    await refused("c", {}, "vendor/far/1.0.0 does not exist: put the source of far 1.0.0 there");
    await cp(at("vendor"), at("d/vendor"), { recursive: true });
    await refused("d", { floors: { models: 1 } }, "floors.models is given");
    await write({ [`${pkg}/package.json`]: packageJson({ ref: "0.9.0" }) });
    await cp(at("vendor"), at("e/vendor"), { recursive: true });
    await refused("e", {}, "scores far 1.0.0, but");
    await write({ [`${pkg}/package.json`]: packageJson({ sha: undefined }) });
    await cp(at("vendor"), at("f/vendor"), { recursive: true });
    await refused("f", {}, "the mirrors entry of far needs a sha");
    const unit = { tsRoot: `${pkg}/lib`, rubyRoot: "vendor/far/1.0.0/lib" };
    const units = [{ ...unit, testRoot: `${pkg}/spec/` }];
    await refused("g", { units }, `testRoot ${pkg}/spec/ has to be ${pkg}/test`);
  });

  it("shows a local package's score in the app's gems level", async () => {
    const levels = { gems: { localPackages: { far: "packages/far", near: "packages/near" } } };
    const roots = { rails: { root: "rails" }, port: { root: "." } };
    await write({
      "rails/Gemfile.lock":
        "GEM\n  specs:\n    far (1.1.0)\n    near (1.0.0)\n\nDEPENDENCIES\n  far\n  near\n",
      "parity.config.ts": `export default ${JSON.stringify({ ...roots, levels })};\n`,
      "packages/far/parity.config.ts": config(),
      "packages/near/package.json": packageJson({ source: "near" }),
    });
    expect(await main(await loadApp(at("parity.config.ts")), ["--surface", "deps"])).toBe(0);
    expect(lines).toContain(
      "  ported (local): far 1.1.0, far, api 4/7 (57.1%), tests 1/2 (50.0%), drift: ported from 1.0.0",
    );
    expect(lines).toContain(
      `  ported (local): near 1.0.0, far, not scored: ${at("packages/near/parity.config.ts")} does not exist`,
    );
  });

  it.runIf(existsSync(CHRONIC))("scores trails' own chronic port", async () => {
    const version = path.basename(CHRONIC);
    const unit = { tsRoot: "packages/chronic/lib", rubyRoot: `vendor/chronic/${version}/lib` };
    const sources = [{ name: "chronic", version }];
    const ported = path.join(ROOT, "packages/chronic");
    await cp(path.join(ported, "lib"), at("packages/chronic/lib/chronic"), { recursive: true });
    await cp(path.join(ported, "lib/chronic.ts"), at("packages/chronic/lib/chronic.ts"));
    await cp(path.join(ported, "test"), at("packages/chronic/test"), { recursive: true });
    for (const part of ["lib", "test"]) {
      const target = at(`vendor/chronic/${version}/${part}`);
      await cp(path.join(CHRONIC, part), target, { recursive: true, dereference: true });
    }
    await write({
      "packages/chronic/package.json": JSON.stringify({
        mirrors: [{ ...mirror, source: "chronic", ref: version }],
      }),
      "packages/chronic/parity.config.ts": `export default ${JSON.stringify({ sources, units: [unit] })};`,
    });
    expect(await gem([at("packages/chronic"), "--missing"])).toBe(0);
    expect(lines).toEqual([
      expect.stringMatching(/ api: ([1-9]\d*)\/\1 \(100\.0%\), (\d+)\/\2 files ported/),
      expect.stringMatching(/ tests: ([1-9]\d*)\/\1 \(100\.0%\), (\d+)\/\2 files ported/),
      NOT_RUN,
    ]);
  });
});
