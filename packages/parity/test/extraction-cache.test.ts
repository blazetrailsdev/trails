import { execFile } from "child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { promisify } from "util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { extractionEntries } from "../lib/extraction-cache.js";

const run = promisify(execFile);
const LIB = path.resolve(import.meta.dirname, "../lib");

describe("extractionEntries", () => {
  const paths = {
    dirs: {
      host: "/v/rails/v8/railties/lib",
      gem: "/v/gem/v1/lib/gem",
      other: "/v/other/v1/lib",
      app: "/repo/app",
    },
    entryFiles: { gem: "/v/gem/v1/lib/gem.rb" },
    extraPaths: { host: ["/v/gem/v1/lib/./gem/railtie.rb"] },
  };
  const lock = (gem: string) => ({
    sources: { rails: { sha: "r" }, gem: { sha: gem }, other: { sha: "o" } },
  });
  const entries = (over: Partial<typeof paths> = {}, gem = "g", extractor = ["x"]) =>
    extractionEntries("rails-api", { ...paths, ...over }, extractor, lock(gem), "/v");
  const changed = (other: ReturnType<typeof entries>) =>
    Object.keys(other).filter((pkg) => other[pkg].key !== entries()[pkg].key);

  it("names an entry for each package whose paths are all in a locked source", () => {
    expect(Object.values(entries()).map((e) => e.name)).toEqual([
      "rails-api-host",
      "rails-api-gem",
      "rails-api-other",
    ]);
  });

  it("re-keys, on a bump, the packages that read a file of the source", () => {
    expect(changed(entries({}, "g2"))).toEqual(["host", "gem"]);
  });

  it("re-keys a package whose own paths changed", () => {
    expect(changed(entries({ dirs: { ...paths.dirs, other: "/v/other/v1/lib/other" } }))).toEqual([
      "other",
    ]);
    expect(changed(entries({ entryFiles: {} as typeof paths.entryFiles }))).toEqual(["gem"]);
  });

  it("re-keys the package another one takes a file from", () => {
    expect(changed(entries({ extraPaths: { host: [] } }))).toEqual(["host", "gem"]);
  });

  it("re-keys every package on an edit of the extractor", () => {
    expect(changed(entries({}, "g", ["y"]))).toEqual(["host", "gem", "other"]);
  });
});

describe("the Ruby extractors' cache", { timeout: 60_000 }, () => {
  let root: string;
  const at = (...rel: string[]) => path.join(root, ...rel);
  const write = async (rel: string, body: string) => {
    await mkdir(path.dirname(at(rel)), { recursive: true });
    await writeFile(at(rel), body);
  };
  const lockRack = (ref: string) =>
    write("sources.lock.json", JSON.stringify({ sources: { rack: { ref } } }));

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "extraction-cache-"));
    await lockRack("v3.1.0");
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  async function extract(kind: "api" | "tests", pkgs: string[], cached = true) {
    const dirs = JSON.stringify(Object.fromEntries(pkgs.map((pkg) => [pkg, at(pkg)])));
    const files = Object.fromEntries(pkgs.map((pkg) => [pkg, at("cache", `${pkg}-key.json`)]));
    const tool = kind === "api" ? "api-compare" : "test-compare";
    const { stdout } = await run("ruby", [path.join(LIB, tool, `extract-ruby-${kind}.rb`)], {
      env: {
        ...process.env,
        PARITY_OUTPUT_DIR: at("out"),
        API_COMPARE_FORCE: "1",
        LIB_PATHS_JSON: dirs,
        TEST_PATHS_JSON: dirs,
        LOCKFILE_PATH: at("sources.lock.json"),
        EXTRACTION_CACHE_JSON: JSON.stringify(cached ? { root, entries: files } : {}),
      },
    });
    const file = at("out", tool, `rails-${kind}.json`);
    const { packages } = JSON.parse(await readFile(file, "utf8")) as {
      packages: Record<string, Record<string, unknown>>;
    };
    return { packages, extracted: [...stdout.matchAll(/^Processing (\w+)/gm)].map((m) => m[1]) };
  }

  it("links cached and fresh packages as a run with no cache does", async () => {
    const hook = "ActiveSupport.on_load(:base) { include Runtime }\nmodule Runtime; end\n";
    await write("hooks/r.rb", hook);
    await write(
      "base/b.rb",
      "class Base\n  ActiveSupport.run_load_hooks(:base, self)\nend\n" +
        "parent = defined?(Runtime) ? Runtime : Object\nclass Child < parent; end\n",
    );
    const both = ["base", "hooks"];
    const { packages } = await extract("api", both, false);
    expect(JSON.stringify(packages.base)).toContain('"bootMixins":[{"kind":"include"');
    expect((await extract("api", ["base"])).extracted).toEqual(["base"]);
    const mixed = await extract("api", both);
    expect(mixed.extracted).toEqual(["hooks"]);
    expect(JSON.stringify(mixed.packages)).toBe(JSON.stringify(packages));
    const warm = await extract("api", both);
    expect(warm.extracted).toEqual([]);
    expect(JSON.stringify(warm.packages)).toBe(JSON.stringify(packages));
  });

  it("extracts again only the tests that read a pin that moved", async () => {
    const test = "class ATest\n  def test_a; end\nend\n";
    await write("plain/a_test.rb", test);
    await write(
      "gated/a_test.rb",
      `class ATest\n  if ::Rack::RELEASE.start_with?("3.1")\n    def test_a; end\n  end\nend\n`,
    );
    const pkgs = ["gated", "plain"];
    expect((await extract("tests", pkgs)).extracted).toEqual(pkgs);
    expect((await extract("tests", pkgs)).extracted).toEqual([]);
    await lockRack("v3.2.0");
    const moved = await extract("tests", pkgs);
    expect(moved.extracted).toEqual(["gated"]);
    expect(moved.packages).toEqual((await extract("tests", pkgs, false)).packages);
  });

  it("extracts over an unreadable entry, and keeps a read one from the prune", async () => {
    await write("plain/a_test.rb", "class ATest\n  def test_a; end\nend\n");
    await write("cache/plain-key.json", "{");
    expect((await extract("tests", ["plain"])).extracted).toEqual(["plain"]);
    await utimes(at("cache/plain-key.json"), 1, 1);
    expect((await extract("tests", ["plain"])).extracted).toEqual([]);
    const { stdout } = await run("ruby", [
      "-e",
      "print File.mtime(ARGV[0]).to_i",
      at("cache/plain-key.json"),
    ]);
    expect(Number(stdout)).toBeGreaterThan(1);
  });

  it("does not write an entry that names the checkout", async () => {
    await write("plain/a_test.rb", `class ATest\n  test "${at("x")}" do; end\nend\n`);
    expect((await extract("tests", ["plain"])).packages.plain.totalTests).toBe(1);
    expect(await readdir(at("cache")).catch(() => [])).toEqual([]);
  });
});
