/**
 * Tests for the stale-build guard: a checkout-based `parity:api:extra` baseline is
 * only trustworthy while every package's `dist` was produced from the sources
 * currently on disk, and `git checkout` never updates `dist`.
 *
 * These build REAL tsc projects rather than faking timestamps. The guard
 * delegates to `tsc`'s own up-to-date computation precisely so it can never
 * disagree with `pnpm build`, and a test that stubbed that oracle out would
 * verify nothing — the previous mtime-based implementation passed a full suite
 * of fixture tests and still failed every CI run.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import {
  ensureFreshBuild,
  NOT_BUILT,
  OUT_OF_DATE,
  staleBuilds,
  staleBuildMessage,
  manifestIsStale,
  railsManifestIsStale,
  sourceDigest,
  sourceDigestPath,
} from "../../lib/api-compare/build-freshness.js";
import type { PackageRoots } from "../../lib/api-compare/config.js";

const tmpDirs: string[] = [];
function mkTmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "build-freshness-"));
  tmpDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function rootFor(packagesDir: string, dir: string, subDir?: string): PackageRoots {
  const packageDir = path.join(packagesDir, dir);
  return {
    dir,
    srcDir: subDir ? path.join(packageDir, "src", subDir) : path.join(packageDir, "src"),
    distDir: path.join(packageDir, "dist"),
    configPath: path.join(packageDir, "tsconfig.json"),
  };
}

/** Lay down a composite package and compile it, exactly as `pnpm build` would. */
function buildPackage(
  packagesDir: string,
  name: string,
  sources: Record<string, string> = { "index.ts": "export const a = 1;\n" },
  references: string[] = [],
): string {
  const pkg = path.join(packagesDir, name);
  fs.mkdirSync(path.join(pkg, "src"), { recursive: true });
  for (const [file, body] of Object.entries(sources)) {
    const full = path.join(pkg, "src", file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body);
  }
  fs.writeFileSync(
    path.join(pkg, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        composite: true,
        declaration: true,
        outDir: "dist",
        rootDir: "src",
        module: "esnext",
        target: "es2022",
        moduleResolution: "bundler",
        skipLibCheck: true,
      },
      include: ["src"],
      references: references.map((ref) => ({ path: path.join(packagesDir, ref) })),
    }),
  );
  for (const ref of references) build(path.join(packagesDir, ref, "tsconfig.json"));
  build(path.join(pkg, "tsconfig.json"));
  return pkg;
}

const TSC = path.join(
  path.dirname(createRequire(import.meta.url).resolve("typescript/package.json")),
  "bin",
  "tsc",
);

function build(configPath: string): void {
  execFileSync("node", [TSC, "--build", configPath]);
}

/**
 * Stand-in for `git checkout` rewriting a tracked file's contents.
 *
 * The mtime is pushed a minute ahead deliberately. tsc's up-to-date check
 * compares timestamps, and a test that rewrites a file in the same clock tick
 * as the build that just produced it reads as up to date — an artifact of
 * writing both instantly, not of the guard. A real checkout is always well
 * separated from the build it invalidates.
 */
function checkoutRewrite(pkg: string, source: string, body: string): void {
  const file = path.join(pkg, "src", source);
  fs.writeFileSync(file, body);
  const ahead = new Date(Date.now() + 60_000);
  fs.utimesSync(file, ahead, ahead);
}

describe("staleBuilds", () => {
  it("reports nothing when every package was built from its current sources", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    buildPackage(packagesDir, "activesupport");
    buildPackage(packagesDir, "trailties");

    expect(await staleBuilds([...rootsOf(packagesDir, "activesupport", "trailties")])).toEqual([]);
  });

  it("reports a package whose sources were checked out after its dist was built", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const pkg = buildPackage(packagesDir, "activesupport");
    buildPackage(packagesDir, "trailties");
    checkoutRewrite(pkg, "index.ts", "export const a = 2;\n");

    expect(await staleBuilds([...rootsOf(packagesDir, "activesupport", "trailties")])).toEqual([
      { dir: "activesupport", status: OUT_OF_DATE },
    ]);
  });

  it("catches a checkout that only DELETES a source file", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const pkg = buildPackage(packagesDir, "arel", {
      "index.ts": "export const a = 1;\n",
      "nodes/casted.ts": "export const b = 2;\n",
    });
    // Every surviving file keeps its mtime; only the project's root set moves.
    fs.rmSync(path.join(pkg, "src", "nodes", "casted.ts"));

    expect(await staleBuilds([rootFor(packagesDir, "arel")])).toEqual([
      { dir: "arel", status: OUT_OF_DATE },
    ]);
  });

  it("does NOT fire when dist was restored from a cache with older mtimes", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const pkg = buildPackage(packagesDir, "activerecord");

    // Exactly CI: `cache-build` restores dist + tsbuildinfo carrying ARCHIVE
    // mtimes, then `actions/checkout` leaves every source stamped "now". The
    // tree is current — the buildinfo agrees with the sources — but every
    // output is older than every input. An mtime oracle fails the whole
    // workspace here; tsc's does not.
    for (const output of [path.join(pkg, "dist"), path.join(pkg, "tsconfig.tsbuildinfo")]) {
      ageTree(output, new Date("2020-01-01T00:00:00Z"));
    }
    const now = new Date();
    for (const source of walk(path.join(pkg, "src"))) fs.utimesSync(source, now, now);
    // CI always runs `pnpm build` between the restore and the comparison. It
    // no-ops on content (nothing is re-emitted, dist keeps its archive mtimes)
    // but refreshes the buildinfo, which is what tsc consults.
    build(path.join(pkg, "tsconfig.json"));

    expect(await staleBuilds([rootFor(packagesDir, "activerecord")])).toEqual([]);
  });

  it("reports a package that was never built", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const pkg = buildPackage(packagesDir, "arel");
    // A dist-less package is NOT harmlessly consistent: importers can't resolve
    // the types it declares, so advisory totals shift the moment a build lands
    // (option keys printed 103 unbuilt vs 104 built on the same tree). tsc alone
    // calls this up to date — the surviving tsbuildinfo vouches for it — which
    // is why the check is ours.
    fs.rmSync(path.join(pkg, "dist"), { recursive: true });

    expect(await staleBuilds([rootFor(packagesDir, "arel")])).toEqual([
      { dir: "arel", status: NOT_BUILT },
    ]);
  });

  it("reports every package of a wholly unbuilt tree", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    for (const name of ["activesupport", "arel"]) {
      fs.rmSync(path.join(buildPackage(packagesDir, name), "dist"), { recursive: true });
    }
    // The state a freshly created worktree is in before its first `pnpm build`,
    // and the one the guard used to wave through entirely.
    expect(await staleBuilds([...rootsOf(packagesDir, "activesupport", "arel")])).toEqual([
      { dir: "activesupport", status: NOT_BUILT },
      { dir: "arel", status: NOT_BUILT },
    ]);
  });

  it("reports a REFERENCED workspace that was never built", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const tse = buildPackage(packagesDir, "tse-compiler", {
      "index.ts": "export const compileJs = 1;\n",
    });
    buildPackage(packagesDir, "actionview", { "index.ts": "export const a = 1;\n" }, [
      "tse-compiler",
    ]);
    fs.rmSync(path.join(tse, "dist"), { recursive: true });

    expect(await staleBuilds([rootFor(packagesDir, "actionview")])).toEqual([
      { dir: "tse-compiler", status: NOT_BUILT },
    ]);
  });

  it("returns an empty list when there are no roots", async () => {
    expect(await staleBuilds([])).toEqual([]);
  });

  it("ignores a workspace that api-compare does not extract", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    buildPackage(packagesDir, "activerecord");
    // `activerecord-cli` is a workspace, not an api-compare package: it cannot
    // affect the TS manifest, so a stale build there must not block a run.
    checkoutRewrite(
      buildPackage(packagesDir, "activerecord-cli"),
      "index.ts",
      "export const a = 2;\n",
    );

    expect(await staleBuilds([rootFor(packagesDir, "activerecord")])).toEqual([]);
  });

  it("reports a REFERENCED workspace that api-compare does not extract", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    // actionview references @blazetrails/tse-compiler, which is not in
    // PACKAGES. A dry build only updates the importer's timestamps when such a
    // reference goes stale, so asking only about
    // the api-compared package would let the stale dist/*.d.ts through.
    buildPackage(packagesDir, "tse-compiler", { "index.ts": "export const compileJs = 1;\n" });
    buildPackage(packagesDir, "actionview", { "index.ts": "export const a = 1;\n" }, [
      "tse-compiler",
    ]);
    checkoutRewrite(
      path.join(packagesDir, "tse-compiler"),
      "index.ts",
      "export const compileJs = 2;\n",
    );

    expect(await staleBuilds([rootFor(packagesDir, "actionview")])).toEqual([
      { dir: "tse-compiler", status: OUT_OF_DATE },
    ]);
  });

  it("does not consult a workspace nothing references", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    buildPackage(packagesDir, "tse-compiler", { "index.ts": "export const compileJs = 1;\n" });
    buildPackage(packagesDir, "actionview", { "index.ts": "export const a = 1;\n" }, [
      "tse-compiler",
    ]);
    // Reachability, not "every workspace": activerecord-cli is referenced by
    // nothing api-compared, so its build state is none of the guard's business.
    checkoutRewrite(
      buildPackage(packagesDir, "activerecord-cli"),
      "index.ts",
      "export const a = 2;\n",
    );

    expect(await staleBuilds([rootFor(packagesDir, "actionview")])).toEqual([]);
  });

  it("collapses roots that share one package directory into a single report", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const pkg = buildPackage(packagesDir, "actionpack", {
      "action-dispatch/http/headers.ts": "export const a = 1;\n",
      "action-controller/base.ts": "export const b = 2;\n",
    });
    checkoutRewrite(pkg, "action-controller/base.ts", "export const b = 3;\n");

    expect(
      await staleBuilds([
        rootFor(packagesDir, "actionpack", "action-dispatch"),
        rootFor(packagesDir, "actionpack", "action-controller"),
      ]),
    ).toEqual([{ dir: "actionpack", status: OUT_OF_DATE }]);
  });

  it("sorts by package directory so the message is stable across runs", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    for (const name of ["trailties", "actionview", "activesupport"]) {
      checkoutRewrite(buildPackage(packagesDir, name), "index.ts", "export const a = 2;\n");
    }
    const stale = await staleBuilds([
      ...rootsOf(packagesDir, "trailties", "actionview", "activesupport"),
    ]);
    expect(stale.map((entry) => entry.dir)).toEqual(["actionview", "activesupport", "trailties"]);
  });

  it("throws rather than reporting fresh when the dry run gives a built project no verdict", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    buildPackage(packagesDir, "activesupport");
    vi.resetModules();
    vi.doMock("child_process", async (importOriginal) => ({
      ...(await importOriginal<typeof import("child_process")>()),
      execFile: (_file: string, _args: string[], callback: (error: null, out: object) => void) =>
        callback(null, { stdout: "", stderr: "" }),
    }));
    try {
      const { staleBuilds: stubbed } = await import("../../lib/api-compare/build-freshness.js");
      await expect(stubbed(rootsOf(packagesDir, "activesupport"))).rejects.toThrow(
        /no verdict for packages\/activesupport/,
      );
    } finally {
      vi.doUnmock("child_process");
      vi.resetModules();
    }
  });
});

function rootsOf(packagesDir: string, ...dirs: string[]): PackageRoots[] {
  return dirs.map((dir) => rootFor(packagesDir, dir));
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function ageTree(target: string, when: Date): void {
  if (fs.statSync(target).isDirectory()) {
    for (const file of walk(target)) fs.utimesSync(file, when, when);
  }
  fs.utimesSync(target, when, when);
}

describe("manifestIsStale", () => {
  function writeManifest(root: string, seconds: number): string {
    const manifest = path.join(root, "ts-api.json");
    fs.writeFileSync(manifest, "{}\n");
    fs.utimesSync(manifest, seconds, seconds);
    return manifest;
  }

  function agedPackage(packagesDir: string, name: string, seconds: number): string {
    const pkg = path.join(packagesDir, name);
    fs.mkdirSync(path.join(pkg, "src"), { recursive: true });
    const file = path.join(pkg, "src", "index.ts");
    fs.writeFileSync(file, "export const a = 1;\n");
    fs.utimesSync(file, seconds, seconds);
    fs.utimesSync(path.join(pkg, "src"), seconds, seconds);
    return pkg;
  }

  it("is false for a manifest written after the last checkout", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    agedPackage(packagesDir, "activesupport", 1000);
    expect(
      await manifestIsStale(writeManifest(root, 5000), [rootFor(packagesDir, "activesupport")]),
    ).toBe(false);
  });

  it("is true when a checkout landed after the manifest was written", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const pkg = agedPackage(packagesDir, "activesupport", 1000);
    const manifest = writeManifest(root, 5000);
    fs.utimesSync(path.join(pkg, "src", "index.ts"), 6000, 6000);

    expect(await manifestIsStale(manifest, [rootFor(packagesDir, "activesupport")])).toBe(true);
  });

  it("is false when only an mtime moved and the recorded source digest still matches", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const pkg = agedPackage(packagesDir, "activesupport", 1000);
    const roots = [rootFor(packagesDir, "activesupport")];
    const manifest = writeManifest(root, 5000);
    fs.writeFileSync(sourceDigestPath(manifest), `${await sourceDigest(roots)}\n`);
    fs.utimesSync(path.join(pkg, "src", "index.ts"), 6000, 6000);

    expect(await manifestIsStale(manifest, roots)).toBe(false);
  });

  it("is true when the content moved since the recorded source digest", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const pkg = agedPackage(packagesDir, "activesupport", 1000);
    const roots = [rootFor(packagesDir, "activesupport")];
    const manifest = writeManifest(root, 5000);
    fs.writeFileSync(sourceDigestPath(manifest), `${await sourceDigest(roots)}\n`);
    fs.writeFileSync(path.join(pkg, "src", "other.ts"), "export const b = 2;\n");

    expect(await manifestIsStale(manifest, roots)).toBe(true);
  });

  it("is true when a rebase landed while the extraction ran, though the manifest is newer", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    const pkg = agedPackage(packagesDir, "solid-queue", 1000);
    const roots = [rootFor(packagesDir, "solid-queue")];
    const manifest = writeManifest(root, 5000);
    fs.writeFileSync(sourceDigestPath(manifest), `${await sourceDigest(roots)}\n`);
    fs.writeFileSync(path.join(pkg, "src", "batch.ts"), "export class Batch {}\n");
    ageTree(path.join(pkg, "src"), new Date(2000 * 1000));

    expect(await manifestIsStale(manifest, roots)).toBe(true);
  });

  it("is false when the manifest does not exist", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    agedPackage(packagesDir, "activesupport", 1000);
    expect(
      await manifestIsStale(path.join(root, "missing.json"), [
        rootFor(packagesDir, "activesupport"),
      ]),
    ).toBe(false);
  });

  it("is false when there are no roots to compare against", async () => {
    const root = mkTmp();
    expect(await manifestIsStale(writeManifest(root, 5000), [])).toBe(false);
  });

  it("ignores a checkout that only touched a workspace api-compare does not extract", async () => {
    const root = mkTmp();
    const packagesDir = path.join(root, "packages");
    agedPackage(packagesDir, "activerecord", 1000);
    const manifest = writeManifest(root, 5000);
    agedPackage(packagesDir, "trails-tsc", 6000);

    expect(await manifestIsStale(manifest, [rootFor(packagesDir, "activerecord")])).toBe(false);
  });
});

describe("staleBuildMessage", () => {
  it("names every stale package and how to fix it", () => {
    const message = staleBuildMessage([
      { dir: "trailties", status: OUT_OF_DATE },
      { dir: "actionview", status: OUT_OF_DATE },
    ]);
    expect(message).toContain("2 package(s)");
    expect(message).toContain("packages/trailties — OutOfDate");
    expect(message).toContain("packages/actionview — OutOfDate");
    expect(message).toContain("pnpm build");
    expect(message).toContain("API_COMPARE_ALLOW_STALE_BUILD=1");
  });

  it("explains that FORCE does not cover build state", () => {
    const message = staleBuildMessage([{ dir: "arel", status: OUT_OF_DATE }]);
    expect(message).toContain("API_COMPARE_FORCE=1 does NOT fix this");
  });

  it("calls out unbuilt packages separately from stale ones", () => {
    const message = staleBuildMessage([
      { dir: "activemodel", status: NOT_BUILT },
      { dir: "arel", status: OUT_OF_DATE },
    ]);
    expect(message).toContain("packages/activemodel — NotBuilt");
    expect(message).toContain("1 of those have no dist at all");
  });

  it("says MISSING rather than stale when nothing was built at all", () => {
    // The fresh-worktree case: calling a tree that was never built "stale"
    // sends the reader looking for a checkout that never happened.
    const message = staleBuildMessage([{ dir: "arel", status: NOT_BUILT }]);
    expect(message).toContain("against a missing build");
    expect(message).not.toContain("against a stale build");
  });

  it("omits the unbuilt paragraph when every package merely went stale", () => {
    const message = staleBuildMessage([{ dir: "arel", status: OUT_OF_DATE }]);
    expect(message).not.toContain("no dist at all");
  });
});

describe("ensureFreshBuild", () => {
  const compile = (packagesDir: string) => async () => {
    build(path.join(packagesDir, "arel", "tsconfig.json"));
  };

  it("runs no build when dist is fresh", async () => {
    const packagesDir = path.join(mkTmp(), "packages");
    buildPackage(packagesDir, "arel");
    const typeBuild = vi.fn(async () => {});
    await ensureFreshBuild([rootFor(packagesDir, "arel")], {}, typeBuild);
    expect(typeBuild).not.toHaveBeenCalled();
  });

  it("builds a stale package, and one whose dist is gone but whose build info is not", async () => {
    const packagesDir = path.join(mkTmp(), "packages");
    const arel = buildPackage(packagesDir, "arel");
    const root = [rootFor(packagesDir, "arel")];
    fs.writeFileSync(path.join(arel, "src/index.ts"), "export const a = 2;\n");
    await ensureFreshBuild(root, {}, compile(packagesDir));
    expect(await staleBuilds(root)).toEqual([]);

    fs.rmSync(path.join(arel, "dist"), { recursive: true });
    expect(await staleBuilds(root)).toEqual([{ dir: "arel", status: NOT_BUILT }]);
    await ensureFreshBuild(root, {}, compile(packagesDir));
    expect(await staleBuilds(root)).toEqual([]);
  });

  it("stops without building when CI is set", async () => {
    const packagesDir = path.join(mkTmp(), "packages");
    const arel = buildPackage(packagesDir, "arel");
    fs.writeFileSync(path.join(arel, "src/index.ts"), "export const a = 2;\n");
    const typeBuild = vi.fn(async () => {});
    await expect(
      ensureFreshBuild([rootFor(packagesDir, "arel")], { CI: "true" }, typeBuild),
    ).rejects.toThrow("packages/arel — OutOfDate");
    expect(typeBuild).not.toHaveBeenCalled();
  });

  it("raises the build's own failure", async () => {
    const packagesDir = path.join(mkTmp(), "packages");
    const arel = buildPackage(packagesDir, "arel");
    fs.writeFileSync(path.join(arel, "src/index.ts"), "export const a = 2;\n");
    const typeBuild = async () => {
      throw new Error("index.ts(1,1): error TS1: no");
    };
    await expect(ensureFreshBuild([rootFor(packagesDir, "arel")], {}, typeBuild)).rejects.toThrow(
      "error TS1: no",
    );
  });
});

describe("railsManifestIsStale", () => {
  const LONG_AGO = 1000;

  function extracted(root: string): { manifest: string; inputs: string[] } {
    const inputs = ["sources.lock.json", "sources.ts", "extract-ruby-api.rb"].map((name) => {
      const file = path.join(root, name);
      fs.writeFileSync(file, `${name}\n`);
      return file;
    });
    const hash = createHash("sha256");
    for (const input of inputs) hash.update(fs.readFileSync(input));
    const manifest = path.join(root, "rails-api.json");
    const inputsHash = hash.digest("hex").slice(0, 16);
    const header = { source: "ruby", generatedAt: "", extractorHash: "0", inputsHash };
    fs.writeFileSync(manifest, JSON.stringify({ ...header, packages: {} }, null, 2));
    return { manifest, inputs };
  }

  it("is true once the lockfile is pinned anew", async () => {
    const { manifest, inputs } = extracted(mkTmp());
    expect(await railsManifestIsStale(manifest, inputs)).toBe(false);
    fs.writeFileSync(inputs[0], "another sha\n");
    expect(await railsManifestIsStale(manifest, inputs)).toBe(true);
  });

  it("is false for a CI cache restore, whose manifest is older than the checkout", async () => {
    const { manifest, inputs } = extracted(mkTmp());
    fs.utimesSync(manifest, LONG_AGO, LONG_AGO);
    expect(await railsManifestIsStale(manifest, inputs)).toBe(false);
  });

  it("is true for a manifest that records no inputs, or an input that is gone", async () => {
    const root = mkTmp();
    const { manifest, inputs } = extracted(root);
    fs.rmSync(inputs[1]);
    expect(await railsManifestIsStale(manifest, inputs)).toBe(true);
    fs.writeFileSync(manifest, '{"source":"ruby","packages":{}}');
    expect(await railsManifestIsStale(manifest, [inputs[0]])).toBe(true);
  });

  it("is false when the manifest does not exist", async () => {
    expect(await railsManifestIsStale(path.join(mkTmp(), "absent.json"), [])).toBe(false);
  });
});
