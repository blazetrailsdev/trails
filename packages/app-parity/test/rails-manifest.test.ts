import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { RAILS_MANIFEST } from "../lib/load-config.js";
import type { RailsManifest } from "../lib/readiness.js";

const PACKAGE = path.join(import.meta.dirname, "..");
const PACKAGES = path.join(PACKAGE, "..");
const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;
const isBuilt = existsSync(path.join(PACKAGES, "ruby-compat/dist/file.js"));

it.runIf(existsSync(RAILS_MANIFEST))("ships the manifest of the vendored Rails", async () => {
  const shipped = JSON.parse(await readFile(RAILS_MANIFEST, "utf8")) as RailsManifest;
  const lock = await readFile(path.join(PACKAGES, "../vendor/sources.lock.json"), "utf8");
  const { sources } = JSON.parse(lock) as { sources: { rails: { ref: string } } };
  expect(shipped.version).toBe(sources.rails.ref);
  expect(shipped.entities["ActiveRecord::QueryMethods"].instance.where[1]).toBe("ported");
});

const NAME = "runs installed, with no vendored Rails and no network";
it.runIf(hasRuby && isBuilt)(NAME, { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "app-parity-installed-"));
  try {
    const modules = path.join(dir, "node_modules");
    const installed = path.join(modules, "@blazetrails/app-parity");
    for (const part of ["bin", "lib", "package.json"]) {
      await cp(path.join(PACKAGE, part), path.join(installed, part), { recursive: true });
    }
    for (const name of ["@blazetrails/ruby-compat", "tsx", "typescript-5"]) {
      await symlink(path.join(PACKAGE, "node_modules", name), path.join(modules, name));
    }
    const unported = { where: ["vendor/rails/v0/q.rb:1", "unported"] };
    const base = { includes: [], extends: [], instance: {}, class: unported, included: {} };
    const manifest = { version: "v0", entities: { "ActiveRecord::Base": base } };
    const files = {
      "package.json": '{ "type": "module" }',
      "parity.config.ts": `export default { rails: { root: "rails" }, port: { root: "." } };`,
      "rails/app/models/post.rb": "class Post < ActiveRecord::Base; def a = Post.where(b: 1); end",
    };
    await mkdir(path.join(dir, "rails/app/models"), { recursive: true });
    for (const [f, source] of Object.entries(files)) await writeFile(path.join(dir, f), source);
    await writeFile(path.join(installed, "lib/rails-manifest.json"), JSON.stringify(manifest));
    const run = (...args: string[]) => {
      const allowed = ["fs-read=*", "fs-write=*", "child-process", "worker", "addons"];
      const flags = ["--permission", ...allowed.map((name) => `--allow-${name}`)];
      const argv = [...flags, path.join(installed, "bin/trails-parity.js"), ...args];
      return spawnSync(process.execPath, argv, { cwd: dir, encoding: "utf8" });
    };
    const { stdout } = run("plan");
    expect(stdout).toContain("unported ActiveRecord::Base.where (vendor/rails/v0/q.rb:1)");
    expect(stdout).toContain("1 models in 1 steps, against Rails v0");
    expect(run("--readiness").stdout).toContain("readiness, against Rails v0:");
    expect(run("parity:api").stderr).toContain("unknown surface parity:api; known: api, tests,");
  } finally {
    await rm(dir, { recursive: true });
  }
});
