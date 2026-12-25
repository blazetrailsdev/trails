/**
 * Pre-gate artifact regeneration for the call-mismatch ratchet
 * (RFC 0083).
 *
 * `lint-call-mismatches.ts` gates an artifact `compare.ts` wrote.
 * Gating whatever is on disk is what makes a sibling PR's deleted TS method
 * surface as `STALE baseline entr(ies)` on a branch that never touched it, and
 * the fix was always "re-extract, then re-run" — so a local run does the
 * re-extraction itself. Regeneration goes through `pnpm parity:api`
 * rather than compare.ts so the extraction manifests compare.ts reads are
 * refreshed first.
 *
 * The opt-out contract: `--no-regen`, API_COMPARE_SKIP_REGEN=1, or any CI
 * value — CI runs the extraction step separately and must not pay for it twice.
 *
 * Hard rules: no node:* imports, no process.* (callers pass their own env),
 * async only.
 */

import { spawn } from "child_process";
import * as fs from "fs/promises";
import * as path from "path";
import { ROOT_DIR, apiComparePackageRoots, type PackageRoots } from "./config.js";
import { manifestIsStale, railsManifestIsStale } from "./build-freshness.js";

/** This package's own `parity`, run directly: `pnpm exec` may first install into the repository. */
export const PARITY_BIN = path.join(import.meta.dirname, "../../bin/parity.js");

export const NO_REGEN_FLAG = "--no-regen";

export const REGEN_SKIP_ARGS = [NO_REGEN_FLAG, "--report", "--unreviewed"];

export const REGEN_SKIP_ENV = "API_COMPARE_SKIP_REGEN";

// A reseed regenerating a stale artifact is the same bug this closes, one
// severity worse: `--write` commits the stale population as the new baseline.
// So `--write` regenerates too — except under API_COMPARE_FORCE, the marker
// that the caller just ran the forced regeneration itself. (The reseed scripts
// pass `--no-regen` as well: their `API_COMPARE_FORCE=1 pnpm parity:api && …`
// assignment prefix applies only to the first command, so the `--write` step
// never sees the env marker.)
export function shouldRegenerate(argv: string[], env: Record<string, string | undefined>): boolean {
  if (argv.some((a) => REGEN_SKIP_ARGS.includes(a))) return false;
  if (argv.includes("--write") && env.API_COMPARE_FORCE) return false;
  return !env.CI && env[REGEN_SKIP_ENV] !== "1";
}

/**
 * The env the regeneration child runs with: the caller's, plus the force
 * marker. Separate from the spawn so the contract is testable without a real
 * `pnpm` on PATH.
 */
export function regenEnv(
  env: Record<string, string | undefined>,
): Record<string, string | undefined> {
  return { ...env, API_COMPARE_FORCE: "1" };
}

/**
 * Run `pnpm parity:api <extraArgs>` to rewrite the artifact the gates read.
 *
 * `extraArgs` is the compare scope. It defaults to the artifact's, the only one
 * compare.ts writes: a plain `pnpm parity:api` computes no call sets at all, so
 * passing [] would regenerate nothing the gate can read.
 *
 * The regeneration is FORCED (RFC 0106). A cached regeneration is a PARTIAL
 * one: `extract-ts-api.ts` serves any package whose own fingerprint and
 * recorded read-set still validate, so the artifact the gate then reads mixes
 * freshly-extracted packages with entries an earlier tree produced. Measured on
 * PR #6647: a plain gate reported nine NEW mismatches in files the branch never
 * touched — each in a package a sibling PR had just moved on `main` — while
 * HIDING the one real row the branch introduced (`errors.ts copy! deep_dup`),
 * which only surfaced in CI. Forced, the same tree reported exactly that row
 * and none of the nine. Rows off a partly-cached artifact are unfalsifiable, so
 * the gate pays the full extraction rather than print them; two of those
 * phantoms became filed-and-closed stories before the artifact was suspected.
 */
export function regenerateArtifact(
  env: Record<string, string | undefined>,
  extraArgs: string[] = ["--calls"],
): Promise<void> {
  const args = ["api", ...extraArgs];
  return new Promise((resolve, reject) => {
    const child = spawn("node", [PARITY_BIN, ...args], {
      cwd: ROOT_DIR,
      env: regenEnv(env),
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`\`parity ${args.join(" ")}\` exited with ${signal ?? code}`));
    });
  });
}

/**
 * Whether `artifactPath` describes other sources than the tree's.
 *
 * The companion to the forced regeneration above, for the runs that skip it:
 * `--no-regen`, API_COMPARE_SKIP_REGEN=1, or CI. Those gate whatever is on
 * disk, and the rows of an artifact of a tree that no longer exists are neither
 * reproducible nor falsifiable.
 *
 * An artifact is derived from the `ts-api.json` beside it, so it is stale when
 * that manifest was written after it, or no longer matches the source digest
 * recorded for it (see `manifestIsStale`). Only an artifact with no manifest
 * beside it is judged by the mtimes of the sources.
 */
export async function artifactIsStale(
  artifactPath: string,
  roots: readonly PackageRoots[] = apiComparePackageRoots(),
): Promise<boolean> {
  const manifestPath = path.join(path.dirname(artifactPath), "ts-api.json");
  const [artifact, manifest] = await Promise.all(
    [artifactPath, manifestPath].map((file) => fs.stat(file).catch(() => null)),
  );
  if (artifact === null) return false;
  if (manifest === null) return manifestIsStale(artifactPath, roots);
  return artifact.mtimeMs < manifest.mtimeMs || manifestIsStale(manifestPath, roots);
}

/**
 * Whether the `rails-api.json` beside `artifactPath` is of other inputs than this
 * checkout's, or was extracted again after the artifact was derived from it.
 */
export async function artifactPredatesRails(artifactPath: string): Promise<boolean> {
  const railsPath = path.join(path.dirname(artifactPath), "rails-api.json");
  const rails = await fs.stat(railsPath).catch(() => null);
  if (rails === null) return false;
  if ((await fs.stat(artifactPath)).mtimeMs < rails.mtimeMs) return true;
  return railsManifestIsStale(railsPath);
}

async function describesAnotherTree(artifactPath: string): Promise<boolean> {
  const name = path.basename(artifactPath);
  if (name === "rails-api.json") return railsManifestIsStale(artifactPath);
  if (name === "ts-api.json") return artifactIsStale(artifactPath);
  const stale = [artifactIsStale(artifactPath), artifactPredatesRails(artifactPath)];
  return (await Promise.all(stale)).includes(true);
}

/**
 * Why `gate`, which never regenerates, cannot read `artifactPath`: it is missing,
 * or it predates the TS sources or the Ruby extraction it describes. `null` when
 * it can, or under `API_COMPARE_ALLOW_STALE_BUILD=1`, which skips the age check.
 * `command` rewrites it.
 */
export async function unreadableArtifactMessage(
  gate: string,
  artifactPath: string,
  env: Record<string, string | undefined>,
  command = "pnpm parity:api",
): Promise<string | null> {
  const present = await fs.access(artifactPath).then(
    () => true,
    () => false,
  );
  if (present) {
    if (env.API_COMPARE_ALLOW_STALE_BUILD === "1") return null;
    if (!(await describesAnotherTree(artifactPath))) return null;
  }
  return (
    `\n${gate}: REFUSING to gate — ${path.relative(ROOT_DIR, artifactPath)} ` +
    `${present ? "predates the sources it describes" : "is missing"}. Regenerate it and re-run:\n` +
    `  ${command}\n`
  );
}

/** {@link unreadableArtifactMessage} for the first of `artifactPaths` it refuses. */
export async function unreadableArtifactsMessage(
  gate: string,
  artifactPaths: readonly string[],
  env: Record<string, string | undefined>,
  command = "pnpm parity:api --calls",
): Promise<string | null> {
  for (const artifactPath of artifactPaths) {
    const message = await unreadableArtifactMessage(gate, artifactPath, env, command);
    if (message !== null) return message;
  }
  return null;
}

/** The operator-facing refusal text for a stale artifact. */
export function staleArtifactMessage(gate: string, artifactPath: string): string {
  return (
    `\n${gate}: REFUSING to gate — ${path.relative(ROOT_DIR, artifactPath)} predates ` +
    "the sources it describes.\n" +
    "Its rows would describe a tree that no longer exists: mismatches converged " +
    "since it was written still flag, and ones introduced since do not. Regenerate " +
    "and re-run:\n" +
    "  API_COMPARE_FORCE=1 pnpm parity:api --calls\n" +
    `Or drop ${NO_REGEN_FLAG}/${REGEN_SKIP_ENV} and let the gate regenerate it itself.\n`
  );
}
