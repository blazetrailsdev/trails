#!/usr/bin/env -S pnpm exec tsx
/**
 * CLI for the assertion-level only-shrink ratchet (RFC 0025). Reads the
 * per-package assertion-count / kind / value totals out of
 * output/convention-comparison.json and gates them against the same artifact as
 * main's CI wrote it for the base commit (RFC 0127, packages/parity/lib/main-artifact.ts);
 * see assertion-ratchet.ts for the contract.
 *
 * Usage:
 *   pnpm parity:test:assertions            # gate (regenerates the artifact first)
 *   pnpm tsx packages/parity/lib/test-compare/lint-assertion-mismatches.ts --no-regen
 *
 * A plain run regenerates the artifact via `pnpm parity:test --json`: gating a
 * STALE convention-comparison.json reports movement that never happened. Opt
 * out with `--no-regen`, TEST_COMPARE_SKIP_REGEN=1, or any CI value — CI writes
 * the artifact in its own test-comparison step and must not pay for it twice.
 *
 * Hard rules: no node:* imports, no process.* outside the CLI entry guard,
 * async fs.
 */
import { spawn } from "child_process";
import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import {
  type ComparisonArtifact,
  countsFromArtifact,
  missingFromArtifact,
  renderExceeded,
  renderMissing,
  renderUnmarked,
  violations,
} from "./assertion-ratchet.js";
import { isTrails, packageRubyNamespaces } from "../config.js";
import { baseOutputs } from "../main-artifact.js";
import { PARITY_BIN } from "../api-compare/gate-regen.js";
import { scopeMismatch, scopeOf, scopedMarks } from "../api-compare/scope.js";
import { outputDir } from "../output-dir.js";
import { ROOT_DIR, parityConfig } from "../root.js";

export const description = "gate the assertion-level only-shrink ratchet";

const ARTIFACT_PATH = path.join(outputDir("test-compare"), "convention-comparison.json");

const BASE_BIN = isTrails(ROOT_DIR) ? "packages/parity/bin/parity.js" : PARITY_BIN;

export const NO_REGEN_FLAG = "--no-regen";
export const REGEN_SKIP_ENV = "TEST_COMPARE_SKIP_REGEN";

export function shouldRegenerate(argv: string[], env: Record<string, string | undefined>): boolean {
  if (argv.includes(NO_REGEN_FLAG)) return false;
  return !env.CI && env[REGEN_SKIP_ENV] !== "1";
}

export function regenerateArtifact(env: Record<string, string | undefined>): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("node", [PARITY_BIN, "test", "--json"], {
      cwd: ROOT_DIR,
      env,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`\`pnpm parity:test --json\` exited with ${signal ?? code}`));
    });
  });
}

async function loadArtifact(file: string): Promise<ComparisonArtifact> {
  let text: string;
  try {
    text = await fs.readFile(file, "utf-8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    throw new Error(
      `Missing ${path.relative(ROOT_DIR, file)} — run \`pnpm parity:test --json\` first to ` +
        "write it.",
      { cause: e },
    );
  }
  return JSON.parse(text) as ComparisonArtifact;
}

/** The artifact pair the gate compares; overridable so tests can drive `main`. */
export interface Paths {
  artifact: string;
  base: string;
}

/** Every name a parity config or a vendored source declares a package under. */
const DECLARED: ReadonlySet<string> = new Set([
  ...parityConfig.packages.flatMap((pkg) => [pkg.name, ...packageRubyNamespaces(pkg)]),
  ...parityConfig.sources.flatMap((source) => source.packages.map((pkg) => pkg.name)),
]);

/**
 * Gate the artifact on disk against the base's. Returns the exit code.
 *
 * A declared base package missing from the artifact means a partial-scope run,
 * so the gate bails on it rather than reporting the package as converged.
 */
export async function gate(paths: Paths, scope: string | null = null): Promise<number> {
  const baseRel = `${path.basename(paths.base)} at the base`;
  const current = countsFromArtifact(await loadArtifact(paths.artifact));
  if (scope !== null) {
    const mismatch = scopeMismatch("assertion-mismatch ratchet", Object.keys(current), scope);
    if (mismatch !== null) {
      console.error(mismatch);
      return 1;
    }
  }
  const base = scopedMarks(countsFromArtifact(await loadArtifact(paths.base)), scope);

  const { missing, retired } = missingFromArtifact(current, base, DECLARED);
  if (retired.length > 0) {
    console.log(`assertion-mismatch ratchet: no longer declared, skipped: ${retired.join(", ")}.`);
  }
  if (missing.length > 0) {
    console.error(renderMissing(missing, baseRel));
    return 1;
  }

  const { exceeded, unmarked } = violations(current, base);
  if (unmarked.length > 0) console.error(renderUnmarked(unmarked, baseRel));
  if (exceeded.length > 0) console.error(renderExceeded(exceeded, baseRel));
  if (exceeded.length > 0 || unmarked.length > 0) return 1;

  console.log("assertion-mismatch ratchet: OK (no counter exceeds its base count).");
  return 0;
}

export async function main(argv: string[] = []): Promise<number> {
  try {
    if (shouldRegenerate(argv, process.env)) {
      console.log("Regenerating output/convention-comparison.json (parity:test --json)…");
      try {
        await regenerateArtifact(process.env);
      } catch (e) {
        console.error(
          `\nassertion-mismatch ratchet: could not regenerate the artifact: ${(e as Error).message}\n` +
            `Re-run with ${NO_REGEN_FLAG} to gate against the artifact already on disk.\n`,
        );
        return 2;
      }
    }
    const scope = scopeOf(argv);
    const base = await baseOutputs(["node", BASE_BIN, "test", "--json"], ROOT_DIR, process.env);
    let code: number;
    try {
      console.log(`assertion-mismatch ratchet: comparing against ${base.sha}.`);
      code = await gate(
        {
          artifact: ARTIFACT_PATH,
          base: path.join(outputDir("test-compare", base.dir), "convention-comparison.json"),
        },
        scope,
      );
    } finally {
      await base.dispose();
    }
    return code;
  } catch (e) {
    console.error(`\nassertion-mismatch ratchet: ${(e as Error).message}\n`);
    return 2;
  }
}

if (path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1] ?? "")) {
  process.exit(await main(process.argv.slice(2)));
}
