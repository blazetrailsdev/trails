/**
 * Guard against measuring `parity:api` / `parity:api:extra` against a BUILD that does
 * not correspond to the checked-out sources — one belonging to a different
 * commit, or (see `staleBuilds`) no build at all.
 *
 * The TS extractor compiles each package with the real module resolver, so an
 * `import … from "@blazetrails/activesupport"` resolves through pnpm's
 * `node_modules` symlink into `packages/activesupport/dist/*.d.ts` — the
 * extracted surface of the IMPORTER depends on the sibling's BUILD OUTPUT.
 *
 * `dist/` is untracked, so `git checkout` never updates it. Taking an
 * `parity:api:extra` baseline the documented way (check out `origin/main`, measure,
 * check the branch back out) therefore measures one commit's sources against
 * the other commit's build, and packages the diff never touched move. No cache
 * layer can repair that: the shared cache is content-keyed and its entries
 * record their resolved read-set, so it already serves exactly what a fresh
 * extraction of the same mismatched tree would produce.
 *
 * WHY `tsc`'S OWN ORACLE AND NOT mtimes. The obvious check — "is some source
 * newer than the newest `.d.ts`?" — is wrong, and CI proves it. `cache-build`
 * restores `packages/<pkg>/dist` plus `tsconfig.tsbuildinfo` from a tarball keyed on
 * a CONTENT hash of every package `src/`, so the restored outputs carry their
 * ARCHIVE mtimes while `actions/checkout` has just written every source at
 * "now". `pnpm build` then correctly no-ops (the buildinfo agrees with the
 * sources), leaving a tree that is perfectly current but looks, by mtime, like
 * every package is stale. An mtime guard fails all 13 packages on every CI run
 * while contradicting the build that just succeeded.
 *
 * So we ask the authority instead. `tsc --build --dry` runs the same up-to-date
 * computation a real `tsc --build` does, which is what wrote the outputs in the
 * first place. By construction the guard can never disagree with a build that
 * just succeeded, and it still names a project it "would build" the moment a
 * checkout rewrites a source — including a delete-only checkout, which moves the
 * project's root file set rather than any surviving file's mtime.
 *
 * It has to be the CLI, and the CLI of the compiler `pnpm build` runs. TS 7 has
 * no programmatic solution builder (RFC 0125), and the TS 5.9.3 builder the
 * `typescript-5` alias still offers reads TS 7's `.tsbuildinfo` as
 * `TsVersionOutputOfDate` for every project. A project the dry run would only
 * "update timestamps" for is up to date: its sources hash to what was built,
 * which is exactly the restored-cache case above.
 *
 * Constraints: async fs only, no `node:` specifiers, no `process` references.
 * The `typescript-5` import is the one unavoidable exception — its `ts.sys` I/O
 * is synchronous and internal to the compiler — and it only parses tsconfigs.
 */
import { existsSync } from "fs";
import * as fs from "fs/promises";
import * as path from "path";
import { execFile } from "child_process";
import { createRequire } from "module";
import { promisify } from "util";
import { createHash } from "crypto";
import ts from "typescript-5";
import {
  APP_PACKAGE_ROOTS,
  OUTPUT_DIR,
  apiComparePackageRoots,
  packageDirPath,
  ROOT_DIR,
} from "./config.js";
import type { PackageRoots } from "./config.js";
import { packageParityConfigFiles, vendoredSourceFiles } from "../config.js";
import { parityConfig } from "../root.js";

/**
 * Reported for a project that has no `dist` at all. Not one of tsc's statuses —
 * tsc calls such a project up to date whenever its `tsconfig.tsbuildinfo`
 * survived — so the guard mints it itself. See `staleBuilds`.
 */
export const NOT_BUILT = "NotBuilt";

/** One package whose build does not correspond to its checked-out sources. */
export interface StaleBuild {
  /** Directory name under `packages/` (not the api-compare package key). */
  dir: string;
  /** `OutOfDate` (tsc would rebuild it) or `NotBuilt`. */
  status: string;
}

/**
 * Reported for a project a non-dry `tsc --build` would rebuild. The dry run
 * names the project without a status type, so the guard mints this one.
 */
export const OUT_OF_DATE = "OutOfDate";

const TSC = path.join(
  path.dirname(createRequire(import.meta.url).resolve("typescript/package.json")),
  "bin",
  "tsc",
);

const WOULD_BUILD = /A non-dry build would build project '(.+)'/g;

const UP_TO_DATE =
  /(?:Project '(.+)' is up to date|would update timestamps for output of project '(.+)')/g;

/** A project in the reference closure: where it builds to, and what to call it. */
interface Project {
  dir: string;
  configPath: string;
  distDir: string;
}

const PARSE_HOST: ts.ParseConfigFileHost = {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: () => {},
};

/**
 * Every project reachable from `seeds` through `references`, including the
 * seeds themselves.
 *
 * Checking only the api-compared packages is not enough: a package can import
 * declaration output from a workspace that is NOT api-compared — `actionview`
 * references `@blazetrails/tse-compiler` — and a dry build would only update
 * the IMPORTER's timestamps when such a reference goes stale. The stale `dist/*.d.ts` would still be what the extractor
 * reads, so the referenced project has to be asked about directly.
 *
 * This does not undo the scoping: the closure is reachability from packages
 * api-compare actually extracts, so a workspace nothing references
 * (`activerecord-cli`, `website`) is still never consulted.
 */
function referenceClosure(seeds: readonly Project[]): Project[] {
  const found = new Map<string, Project>();
  const queue = [...seeds];
  while (queue.length > 0) {
    const project = queue.pop()!;
    if (found.has(project.configPath)) continue;
    found.set(project.configPath, project);
    const parsed = ts.getParsedCommandLineOfConfigFile(project.configPath, {}, PARSE_HOST);
    for (const reference of parsed?.projectReferences ?? []) {
      const configPath = resolveProjectConfig(reference.path);
      if (configPath && !found.has(configPath)) queue.push(toProject(configPath));
    }
  }
  return [...found.values()];
}

/** A `references` entry may name a directory or the tsconfig itself. */
function resolveProjectConfig(referencePath: string): string | null {
  if (referencePath.endsWith(".json")) return referencePath;
  const candidate = path.join(referencePath, "tsconfig.json");
  return ts.sys.fileExists(candidate) ? candidate : null;
}

function toProject(configPath: string): Project {
  const projectDir = path.dirname(configPath);
  const parsed = ts.getParsedCommandLineOfConfigFile(configPath, {}, PARSE_HOST);
  return {
    dir: path.basename(projectDir),
    configPath,
    distDir: parsed?.options.outDir ?? path.join(projectDir, "dist"),
  };
}

/** Whether `dir` holds at least one `.d.ts` — i.e. the package was ever built. */
async function hasDeclarations(dir: string): Promise<boolean> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (await hasDeclarations(path.join(dir, entry.name))) return true;
    } else if (entry.name.endsWith(".d.ts")) {
      return true;
    }
  }
  return false;
}

/**
 * Every root in `roots` whose build does not correspond to its sources.
 *
 * `roots` is the extractor's own package set (`apiComparePackageRoots`), NOT a
 * listing of `packages/` — a workspace api-compare never extracts cannot affect
 * the manifest and must not be able to block a run. Roots sharing a directory
 * (the four actionpack packages) share one tsconfig and collapse to one report.
 *
 * A root with no `dist` is reported as `NotBuilt`. It was once treated as
 * benign ("resolves to nothing at every commit, so it's consistent"), and that
 * is measurably false: on an UNBUILT worktree the extractor cannot resolve a
 * type an importer pulls from a sibling package's declarations, so the method
 * carrying it silently leaves whichever population needed that type.
 * `serializableHash` (activerecord/serialization.ts) takes its options type
 * from activemodel, and the option-key summary prints 103 pairs on an unbuilt
 * tree against 104 on the same tree after `pnpm build`. (Only the option-key
 * total moved on that tree — arity, literals and calls were identical — but
 * nothing confines the mechanism to option keys; any total read off a
 * cross-package type can move the same way.) A run-order-dependent total is
 * exactly the fabricated ±1 this guard exists to prevent, so an unbuilt package
 * has to fail the same way a stale one does.
 *
 * `NotBuilt` is ours rather than tsc's on purpose — tsc reports a project whose
 * `dist` was deleted but whose `tsconfig.tsbuildinfo` survives as up to date,
 * so deferring to it would let a removed build through.
 *
 * The dry run's verdicts are English CLI prose, and prose fails OPEN: a reworded
 * message or another locale matches nothing, which would read as "every package
 * is fresh". So the run is pinned to `--locale en`, and a built project that
 * gets none of the three verdicts (would build, would update timestamps, is up
 * to date) makes this throw rather than report it fresh.
 */
export async function staleBuilds(roots: readonly PackageRoots[]): Promise<StaleBuild[]> {
  return (await staleProjects(roots)).map(({ dir, status }) => ({ dir, status }));
}

type StaleProject = StaleBuild & Pick<Project, "configPath">;

async function staleProjects(roots: readonly PackageRoots[]): Promise<StaleProject[]> {
  const seeds = new Map<string, Project>();
  for (const root of roots) {
    seeds.set(root.configPath, {
      dir: root.dir,
      configPath: root.configPath,
      distDir: root.distDir,
    });
  }
  const candidates = referenceClosure([...seeds.values()]);
  const hasDist = await Promise.all(candidates.map((project) => hasDeclarations(project.distDir)));
  const built = candidates.filter((_, i) => hasDist[i]);
  const stale: StaleProject[] = candidates
    .filter((_, i) => !hasDist[i])
    .map(({ dir, configPath }) => ({ dir, configPath, status: NOT_BUILT }));

  if (built.length > 0) {
    const { stdout } = await promisify(execFile)("node", [
      TSC,
      "--build",
      "--dry",
      "--locale",
      "en",
      ...built.map((project) => project.configPath),
    ]);
    const wouldBuild = new Set(
      [...stdout.matchAll(WOULD_BUILD)].map((match) => path.resolve(match[1])),
    );
    const upToDate = new Set(
      [...stdout.matchAll(UP_TO_DATE)].map((match) => path.resolve(match[1] ?? match[2])),
    );
    const unaccounted = built.filter((project) => {
      const configPath = path.resolve(project.configPath);
      return !wouldBuild.has(configPath) && !upToDate.has(configPath);
    });
    if (unaccounted.length > 0) {
      throw new Error(
        `tsc --build --dry gave no verdict for ${unaccounted
          .map((project) => projectLabel(project.dir))
          .join(", ")}; refusing to report them fresh.\n${stdout}`,
      );
    }
    for (const project of built) {
      if (wouldBuild.has(path.resolve(project.configPath))) {
        stale.push({ dir: project.dir, configPath: project.configPath, status: OUT_OF_DATE });
      }
    }
  }
  return stale.sort((a, b) => (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : 0));
}

/**
 * Whether `manifestPath` predates the sources it claims to describe.
 *
 * `parity:api:extra` reads the manifests `parity:api` left behind rather than
 * re-extracting, so running it alone after a checkout reports the PREVIOUS
 * commit's totals with nothing to signal it — the same stale baseline the build
 * guard exists to stop, one step further downstream.
 *
 * The oracle is the {@link sourceDigest} recorded beside the manifest, taken
 * before the extraction reads a source. The manifest's mtime is not one: a
 * rebase that lands while an extraction runs leaves a manifest of the old
 * sources that is newer than the new ones. With no digest, mtimes decide. Missing
 * manifests are not stale; the caller already has a better error for that.
 */
export async function manifestIsStale(
  manifestPath: string,
  roots: readonly PackageRoots[],
): Promise<boolean> {
  let manifestMtime: number;
  try {
    manifestMtime = (await fs.stat(manifestPath)).mtimeMs;
  } catch {
    return false;
  }
  const recorded = await fs.readFile(sourceDigestPath(manifestPath), "utf-8").catch(() => null);
  if (recorded === null) {
    const newest = await Promise.all(roots.map((root) => newestSourceMtime(root.srcDir)));
    return newest.some((mtime) => mtime > manifestMtime);
  }
  return recorded.trim() !== (await sourceDigest(roots));
}

/**
 * A constant table `class-paths.ts` writes. It exports nothing, so the
 * extractor records nothing from it and {@link sourceDigest} leaves it out.
 */
export const CONSTANT_TABLE = /(^|\/)constants\.(.+\.)?generated\.ts$/;

/** Where `extract-ts-api.ts` records the {@link sourceDigest} a manifest was built from. */
export function sourceDigestPath(manifestPath: string): string {
  return `${manifestPath}.sources`;
}

/**
 * A content digest over the same `.ts` sources {@link newestSourceMtime} reads
 * mtimes from, keyed by repo-independent relative path, so a renamed, added or
 * deleted file moves it and a touched one does not. A {@link CONSTANT_TABLE}
 * is not a source.
 */
export async function sourceDigest(roots: readonly PackageRoots[]): Promise<string> {
  const files = (await Promise.all(roots.map((root) => sourceFiles(root.srcDir, root.dir)))).flat();
  const entries = await Promise.all(
    files.map(async ([rel, full]) => {
      const content = await fs.readFile(full).catch(() => null);
      const digest = content === null ? "-" : createHash("sha1").update(content).digest("hex");
      return `${rel}\t${digest}`;
    }),
  );
  entries.sort();
  return createHash("sha1").update(entries.join("\n")).digest("hex");
}

/** The files `extract-ruby-api.rb`'s `ruby_api_inputs` hashes into `inputsHash`, in its order. */
export function rubyApiInputs(): string[] {
  return [
    ...vendoredSourceFiles(parityConfig, ROOT_DIR),
    path.join(ROOT_DIR, "parity.config.ts"),
    ...packageParityConfigFiles(ROOT_DIR),
    path.join(import.meta.dirname, "../vendored-sources.ts"),
    path.join(import.meta.dirname, "../extraction-cache.rb"),
    path.join(import.meta.dirname, "extract-ruby-api.rb"),
  ];
}

const INPUTS_HASH = /"inputsHash":\s*"([0-9a-f]+)"/;

/**
 * Whether the Ruby manifest at `manifestPath` was extracted from other inputs
 * than this checkout's: the lockfile that pins the vendored sources, the
 * configs that name their paths, and the extractor.
 *
 * The oracle is the `inputsHash` the extractor stamps into the manifest and no
 * mtime: CI restores both the clones and this manifest from an `actions/cache`
 * tarball with their archive mtimes, under inputs the checkout has just
 * written. A missing manifest is not stale; the caller has a better error for
 * that.
 */
export async function railsManifestIsStale(
  manifestPath: string,
  inputs: readonly string[] = rubyApiInputs(),
): Promise<boolean> {
  const handle = await fs.open(manifestPath, "r").catch(() => null);
  if (handle === null) return false;
  let header: string;
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(4096), 0, 4096, 0);
    header = buffer.toString("utf8", 0, bytesRead);
  } finally {
    await handle.close();
  }
  const contents = await Promise.all(inputs.map((file) => fs.readFile(file).catch(() => null)));
  const hash = createHash("sha256");
  for (const content of contents) {
    if (content === null) return true;
    hash.update(content);
  }
  return INPUTS_HASH.exec(header)?.[1] !== hash.digest("hex").slice(0, 16);
}

/** Why the two manifests in {@link OUTPUT_DIR} cannot be measured, or `null` when they can. */
export async function staleManifestsMessage(
  env: Record<string, string | undefined>,
): Promise<string | null> {
  if (env.API_COMPARE_ALLOW_STALE_BUILD === "1") return null;
  const [ts, rails] = await Promise.all([
    manifestIsStale(path.join(OUTPUT_DIR, "ts-api.json"), apiComparePackageRoots()),
    railsManifestIsStale(path.join(OUTPUT_DIR, "rails-api.json")),
  ]);
  const reasons = [
    ...(ts ? ["output/ts-api.json predates the api-compared package sources."] : []),
    ...(rails
      ? [
          "output/rails-api.json was extracted from another lockfile, parity config or\n" +
            "extractor than this checkout's.",
        ]
      : []),
  ];
  if (reasons.length === 0) return null;
  return `${reasons.join("\n")}\nRun \`pnpm parity:api\` to regenerate the manifests before measuring.`;
}

async function sourceFiles(dir: string, rel: string): Promise<[string, string][]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found = await Promise.all(
    entries.map(async (entry): Promise<[string, string][]> => {
      const full = path.join(dir, entry.name);
      const childRel = `${rel}/${entry.name}`;
      if (entry.isDirectory()) return sourceFiles(full, childRel);
      if (!entry.name.endsWith(".ts") || entry.name.endsWith(".d.ts")) return [];
      if (CONSTANT_TABLE.test(entry.name)) return [];
      return [[childRel, full]];
    }),
  );
  return found.flat();
}

/**
 * Newest mtime at or under `dir` among `.ts` sources AND the directories
 * themselves, or 0 if unreadable. Directories count so a checkout that only
 * DELETES a file — every surviving file keeps its mtime, only the parent
 * directory moves — is still seen.
 */
async function newestSourceMtime(dir: string): Promise<number> {
  let entries;
  let newest: number;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
    newest = (await fs.stat(dir)).mtimeMs;
  } catch {
    return 0;
  }
  const found = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return newestSourceMtime(full);
      if (!entry.name.endsWith(".ts") || entry.name.endsWith(".d.ts")) return 0;
      try {
        return (await fs.stat(full)).mtimeMs;
      } catch {
        return 0;
      }
    }),
  );
  return found.reduce((a, b) => (b > a ? b : a), newest);
}

function projectLabel(dir: string): string {
  return path.relative(ROOT_DIR, packageDirPath(dir)) || ".";
}

/** The operator-facing failure text for a non-empty `staleBuilds` result. */
export function staleBuildMessage(stale: StaleBuild[]): string {
  const missing = stale.filter((entry) => entry.status === NOT_BUILT).length;
  const noun = missing === stale.length ? "a missing build" : "a stale build";
  return [
    `parity:api would measure ${stale.length} package(s) against ${noun}:`,
    ...stale.map((entry) => `  ${projectLabel(entry.dir)} — ${entry.status}`),
    "",
    "Cross-package imports resolve through packages/<pkg>/dist/*.d.ts, so what",
    "the extractor sees depends on those declarations. Run `pnpm build` and",
    "re-run.",
    ...(missing < stale.length
      ? [
          "",
          "git does not update dist on checkout, so a stale one makes these totals",
          "mix one commit's sources with another commit's build output.",
        ]
      : []),
    ...(missing > 0
      ? [
          "",
          `${missing} of those have no dist at all. An unbuilt package does not`,
          "resolve to nothing harmlessly: a type an importer pulls from it goes",
          "unresolved, and the method carrying it drops out of the advisory",
          "populations — the option-key summary alone moves by a pair — so the",
          "totals change on the next run purely because a build happened in",
          "between.",
        ]
      : []),
    "",
    "API_COMPARE_FORCE=1 does NOT fix this — it clears the extractor caches",
    "(local mtime-keyed and shared content-keyed) and nothing else; build state",
    "is not a cache. Set API_COMPARE_ALLOW_STALE_BUILD=1 to measure anyway",
    "(totals are not a trustworthy baseline).",
  ].join("\n");
}

function buildInfoPath(configPath: string): string {
  const options =
    ts.getParsedCommandLineOfConfigFile(configPath, {}, PARSE_HOST)?.options ?? ({} as const);
  if (options.tsBuildInfoFile !== undefined) return options.tsBuildInfoFile;
  const projectDir = path.dirname(configPath);
  const below = path.relative(options.rootDir ?? projectDir, projectDir);
  const name = `${path.basename(configPath, ".json")}.tsbuildinfo`;
  return path.join(options.outDir ?? projectDir, below, name);
}

async function typeBuild(): Promise<void> {
  const own = "scripts/typecheck.mjs";
  const args = existsSync(path.join(ROOT_DIR, own)) ? [own] : [TSC, "--build"];
  try {
    await promisify(execFile)("node", args, {
      cwd: ROOT_DIR,
      maxBuffer: 1 << 28,
    });
  } catch (error) {
    const { stdout = "", stderr = "" } = error as { stdout?: string; stderr?: string };
    throw new Error(
      `the type build failed, so nothing was measured:\n${stdout}${stderr}\n` +
        "Rerun it alone with `pnpm typecheck`.",
      { cause: error },
    );
  }
}

/**
 * Leaves `roots` with a current build, or throws. With `CI` set a stale one is
 * the job's error; elsewhere the type build runs first. `tsc --build` skips a
 * project whose `dist` is gone but whose build info survived, so that goes too.
 */
export async function ensureFreshBuild(
  roots: readonly PackageRoots[],
  env: Record<string, string | undefined>,
  build: () => Promise<void> = typeBuild,
): Promise<void> {
  const stale = await staleProjects(roots);
  if (stale.length === 0) return;
  if (env.CI) throw new Error(staleBuildMessage(stale));
  console.error(
    `parity: ${stale.length} package build(s) stale or missing; running the type build`,
  );
  for (const project of stale) {
    if (project.status === NOT_BUILT)
      await fs.rm(buildInfoPath(project.configPath), { force: true });
  }
  await build();
  const left = await staleBuilds(roots);
  if (left.length > 0) throw new Error(staleBuildMessage(left));
}

/** {@link ensureFreshBuild} for every package the extractor reads through its `dist`. */
export async function ensureMeasurableBuild(
  env: Record<string, string | undefined>,
): Promise<void> {
  if (env.API_COMPARE_ALLOW_STALE_BUILD === "1") return;
  await ensureFreshBuild(
    apiComparePackageRoots().filter((root) => !Object.hasOwn(APP_PACKAGE_ROOTS, root.dir)),
    env,
  );
}
