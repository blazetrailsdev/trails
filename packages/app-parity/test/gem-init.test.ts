import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rubyTestFileToTs } from "../lib/app-compare.js";
import { gem } from "../lib/gem-compare.js";
import { gemInit } from "../lib/gem-init.js";
import { findConfigFile, resolveApp, type App } from "../lib/load-config.js";

const ROOT = path.join(import.meta.dirname, "../../..");
const CHRONIC = path.join(ROOT, "vendor/chronic/v0.10.2");
const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const isBuilt = existsSync(path.join(ROOT, "packages/activesupport/dist/index.d.ts"));
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;
const GIT_ENV = { GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined };

const FAR = {
  "far/far.gemspec": "",
  "far/lib/far.rb": "module Far; def self.go = 1; class Base; def initialize(a) = 1; end; end",
  "far/lib/far/car.rb":
    "class Far::Car < Far::Base\n  class NotImplementedError < ::NotImplementedError; end\n  class TimeoutError < ::Timeout::Error; end\n  class Late < RuntimeError; end\n  def self.new = 1\n  def initialize = 1\nend",
  "far/lib/far/van.rb": "class Far::Van::Car < Far::Car; end",
  "far/lib/generators/far/templates/a.rb": "class Post; end",
  "far/test/car_test.rb":
    'class CarTest < Test\n  test "a \\"b\\"\\r" do; end\nend\nclass VanTest < Test\n  def test_goes_far; end\nend',
  "far/test/bus_test.rb":
    'describe Far do; it "stops" do; end; describe "a bus" do; it("goes") { }; end; end',
  "far/test/test_van.rb": "class TestVan < Test; def test_x = 1; end",
};

let dir: string, lines: string[], app: App;

const at = (file: string): string => path.join(dir, file);
const read = (file: string) => readFile(at(file), "utf8");

function run(command: string, args: readonly string[], cwd: string): string {
  const env = { ...process.env, ...GIT_ENV };
  const { status, stdout, stderr } = spawnSync(command, args, { cwd, env, encoding: "utf8" });
  expect(status, stdout + stderr).toBe(0);
  return stdout.trim();
}

async function write(files: Record<string, string>): Promise<void> {
  for (const [file, source] of Object.entries(files)) {
    await mkdir(path.dirname(at(file)), { recursive: true });
    await writeFile(at(file), source);
  }
}

async function typecheck(pkg: string) {
  await mkdir(at("node_modules/@blazetrails"), { recursive: true });
  for (const name of ["activesupport", "ruby-compat"]) {
    await symlink(path.join(ROOT, "packages", name), at(`node_modules/@blazetrails/${name}`));
  }
  await symlink(path.join(ROOT, "node_modules/vitest"), at("node_modules/vitest"));
  const args = ["exec", "tsc", "--noEmit", "-p", at(pkg)];
  return spawnSync("pnpm", args, { cwd: ROOT, encoding: "utf8" });
}

function commit(repo: string): string {
  const identity = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"];
  run("git", ["init", "--quiet"], at(repo));
  run("git", ["add", "--all"], at(repo));
  run("git", [...identity, "commit", "--quiet", "--message", "gem"], at(repo));
  return run("git", ["rev-parse", "HEAD"], at(repo));
}

const gitLock = (revision: string): string =>
  `GIT\n  remote: file://${at("repo")}\n  revision: ${revision}\n  specs:\n    far (1.0.0)\n`;

async function serveChronic(): Promise<void> {
  await cp(CHRONIC, at("server"), {
    recursive: true,
    dereference: true,
    filter: (file) => path.basename(file) !== ".git",
  });
  run("git", ["init", "--quiet"], at("server"));
  run("git", ["add", "--all"], at("server"));
  run("ruby", ["-S", "gem", "build", "chronic.gemspec"], at("server"));
  await mkdir(at("server/gems"));
  await rename(at("server/chronic-0.10.2.gem"), at("server/gems/chronic-0.10.2.gem"));
  const lock = `GEM\n  remote: file://${at("server")}/\n  specs:\n    chronic (0.10.2)\n`;
  await write({ "rails/Gemfile.lock": lock });
}

async function commitFar(): Promise<string> {
  await write(Object.fromEntries(Object.entries(FAR).map(([f, s]) => [`repo/${f}`, s])));
  const sha = commit("repo");
  await write({ "rails/Gemfile.lock": gitLock(sha) });
  return sha;
}

describe.runIf(hasRuby)("gem init", () => {
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "gem-init-"));
    lines = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
    const roots = { rails: { root: "rails" }, port: { root: "." } };
    app = resolveApp(roots, at("parity.config.ts"));
    await write({
      "package.json": '{ "type": "module", "devDependencies": { "vitest": "^5.0.0" } }',
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true });
  });

  it.runIf(existsSync(CHRONIC))("starts a port of chronic from its gem", async () => {
    await serveChronic();
    expect(await gemInit(app, ["chronic"])).toBe(0);
    const gem = await readFile(at("server/gems/chronic-0.10.2.gem"));
    const pin = { ref: "0.10.2", sha: createHash("sha256").update(gem).digest("hex") };
    expect(JSON.parse(await read("vendor/sources.lock.json"))).toEqual({
      sources: { chronic: pin },
    });
    expect(existsSync(at(`vendor/chronic/${pin.ref}/lib/chronic.rb`))).toBe(true);
    expect(JSON.parse(await read("packages/chronic/package.json"))).toMatchObject({
      name: "chronic",
      exports: { ".": "./lib/chronic.ts" },
      dependencies: { "@blazetrails/ruby-compat": expect.any(String) },
      devDependencies: { typescript: "*", vitest: "^5.0.0" },
      mirrors: [{ source: "chronic", ...pin }],
    });
    const config = (await import(at("packages/chronic/parity.config.ts"))) as { default: unknown };
    expect(config.default).toEqual({
      sources: [{ name: "chronic", version: "0.10.2" }],
      units: [
        {
          name: "chronic",
          tsRoot: "packages/chronic/lib",
          testRoot: "packages/chronic/test/",
          rubyRoot: `vendor/chronic/${pin.ref}/lib`,
        },
      ],
    });
    expect(existsSync(at("packages/chronic/lib/chronic/repeaters/repeater-day.ts"))).toBe(true);
    expect(await read("packages/chronic/test/token.test.ts")).toBe(
      'import { describe, it } from "vitest";\n\ndescribe("TestToken", () => {\n  it.skip("token", () => {});\n});\n',
    );
  });

  it.runIf(isBuilt && existsSync(CHRONIC))("writes a chronic package that typechecks", async () => {
    await serveChronic();
    await gemInit(app, ["chronic"]);
    expect(await typecheck("packages/chronic")).toMatchObject({ status: 0, stdout: "" });
  });

  it.runIf(isBuilt)("writes a package whose names collide that typechecks", async () => {
    await commitFar();
    await gemInit(app, ["far"]);
    expect(await typecheck("packages/far")).toMatchObject({ status: 0, stdout: "" });
  });

  it("writes the same package.json again when the stubs are there", async () => {
    await commitFar();
    await gemInit(app, ["far"]);
    const manifest = await read("packages/far/package.json");
    expect(JSON.parse(manifest)).toMatchObject({
      exports: { ".": "./lib/far.ts" },
      dependencies: { "@blazetrails/ruby-compat": expect.any(String) },
    });
    await rm(at("packages/far/package.json"));
    await gemInit(app, ["far"]);
    expect(await read("packages/far/package.json")).toBe(manifest);
  });

  it("records an unrecorded source only when it is the released one", async () => {
    const sha = await commitFar();
    await gemInit(app, ["far"]);
    const lock = await read("vendor/sources.lock.json");
    await rm(at("vendor/sources.lock.json"));
    await gemInit(app, ["far"]);
    expect(await read("vendor/sources.lock.json")).toBe(lock);
    await rm(at("vendor/sources.lock.json"));
    await write({ [`vendor/far/${sha}/far/lib/far.rb`]: "module Near; end" });
    await expect(gemInit(app, ["far"])).rejects.toThrow("is not far 1.0.0 as released");
    expect(existsSync(at("vendor/sources.lock.json"))).toBe(false);
  });

  it("writes a package that gem scores, with every test skipped", async () => {
    const sha = await commitFar();
    await gemInit(app, ["far"]);
    lines.length = 0;
    expect(await gem([at("packages/far")])).toBe(0);
    expect(lines[0]).toBe(`far ${sha} api: 4/4 (100.0%), 2/2 files ported, 0 excluded`);
    expect(lines[1]).toContain("tests: 0/5 (0.0%), 3/3 files ported, 5 of the rest skipped");
  });

  it("finds the app's config from inside the package", async () => {
    await commitFar();
    await gemInit(app, ["far"]);
    const roots = 'rails: { root: "rails" }, port: { root: "." }';
    await write({ "parity.config.ts": `export default { ${roots} };` });
    expect(await findConfigFile(at("packages/far"))).toBe(at("parity.config.ts"));
  });

  it("pairs test_x.rb with x.test.ts, unless x_test.rb is there", () => {
    const own = ["test/system/test-van.test.ts", "test/system/test-van.system.test.ts"];
    const bare = ["test/system/van.test.ts", "test/system/van.system.test.ts"];
    expect(rubyTestFileToTs("test/system/test_van.rb")).toEqual([...bare, ...own]);
    const tests = [{ name: "a", line: 1 }];
    const twin = { "test/system/van_test.rb": { tests } };
    expect(rubyTestFileToTs("test/system/test_van.rb", twin)).toEqual(own);
    expect(rubyTestFileToTs("test/test_helper_test.rb")[0]).toBe("test/test-helper.test.ts");
  });

  it("fetches a git gem at its revision, and keeps the files that exist", async () => {
    const sha = await commitFar();
    await gemInit(app, ["far"]);
    expect(await readdir(at(`vendor/far/${sha}`))).toEqual(["far"]);
    expect(await read("packages/far/parity.config.ts")).toContain(
      `rubyRoot: "vendor/far/${sha}/far/lib"`,
    );
    expect(await readdir(at("packages/far/lib/far"))).toEqual(["car.ts", "van.ts"]);
    expect(await read("packages/far/test/car.test.ts")).toBe(
      'import { describe, it } from "vitest";\n\ndescribe("CarTest", () => {\n  it.skip("a \\"b\\"\\r", () => {});\n});\n\ndescribe("VanTest", () => {\n  it.skip("goes far", () => {});\n});\n',
    );
    expect(await readdir(at("packages/far/test"))).toEqual([
      "bus.test.ts",
      "car.test.ts",
      "van.test.ts",
    ]);
    expect(await read("packages/far/test/bus.test.ts")).toBe(
      'import { describe, it } from "vitest";\n\ndescribe("Far", () => {\n  describe("a bus", () => {\n    it.skip("goes", () => {});\n  });\n\n  it.skip("stops", () => {});\n});\n',
    );

    const edited = Object.fromEntries(
      ["package.json", "parity.config.ts", "tsconfig.json", "lib/far.ts", "test/car.test.ts"].map(
        (file) => [`packages/far/${file}`, "{}"],
      ),
    );
    await write(edited);
    await rm(at("packages/far/lib/far/car.ts"));
    await rm(at("repo"), { recursive: true });
    lines.length = 0;
    await gemInit(app, ["far"]);
    expect(lines).toEqual([
      "wrote lib/far/car.ts",
      `packages/far: 1 file(s) written for far ${sha}`,
      `  package.json was kept, and does not mirror it: its mirrors entry needs {"source":"far","ref":"${sha}","sha":"${sha}"}`,
      `  parity.config.ts needs version ${sha} and rubyRoot vendor/far/${sha}/far/lib`,
      '  to count it as ported, set levels.gems.localPackages to {"far":"packages/far"}',
    ]);
    for (const [file, source] of Object.entries(edited)) expect(await read(file)).toBe(source);
  });

  it("refuses a source that is not the recorded one", async () => {
    await write({ "repo/far.gemspec": "" });
    const sha = commit("repo");
    const recorded = { sources: { far: { ref: sha, sha: "0".repeat(40) } } };
    const lock = JSON.stringify(recorded);
    await write({ "rails/Gemfile.lock": gitLock(sha), "vendor/sources.lock.json": lock });
    await expect(gemInit(app, ["far"])).rejects.toThrow(
      `far 1.0.0 has the sha ${sha}, but ${"0".repeat(40)} is recorded`,
    );
    expect(await readdir(at("vendor/far"))).toEqual([]);
    expect(existsSync(at("packages"))).toBe(false);
    expect(await read("vendor/sources.lock.json")).toBe(lock);
  });

  it("names what it cannot fetch", async () => {
    await expect(gemInit(app, ["far"])).rejects.toThrow("Gemfile.lock does not exist");
    const gem = `GEM\n  remote: file://${dir}/none/\n  specs:\n    far (1.0.0)\n    up (../../up)\n`;
    const local = "PATH\n  remote: engines/near\n  specs:\n    near (1.0.0)\n";
    await write({ "rails/Gemfile.lock": `${local}\n${gem}` });
    await expect(gemInit(app, [])).rejects.toThrow("usage: trails-parity gem init <gem>");
    await expect(gemInit(app, ["gone"])).rejects.toThrow("locks no gem named gone");
    await expect(gemInit(app, ["near"])).rejects.toThrow("its source is engines/near in the app");
    await expect(gemInit(app, ["up"])).rejects.toThrow("which is not a version");
    await expect(gemInit(app, ["far"])).rejects.toThrow("could not download far 1.0.0");
    await write({ "rails/Gemfile.lock": gitLock("0".repeat(40)) });
    await expect(gemInit(app, ["far"])).rejects.toThrow(/could not clone file:.* at 0{40}/);
  });
});
