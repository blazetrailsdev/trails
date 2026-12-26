#!/usr/bin/env -S pnpm exec tsx
/**
 * parity:api:reasons — enforce the `@missingRailsCall` empty-reason contract in CI.
 *
 * `parseJsdoc` (build.ts) already rejects a bare or whitespace-only tag, but
 * its only caller is `parity:api:build`: an opt-in developer command with no CI job,
 * which also needs the call-mismatch artifact and rewrites source files.
 * This lint runs that same check over every JSDoc block under
 * `packages/<pkg>/src` — read-only and artifact-free — so the tag is gated
 * like its sibling `@noRailsEquivalent` (validated by `noRailsEquivalentReason`
 * on every `parity:api:extra` / `parity:api` run).
 *
 * Usage:
 *   pnpm parity:api:reasons
 *
 * Hard rules: no node:* imports, no process.* outside the CLI entry guard.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { ROOT_DIR, ROOT_PACKAGE_DIRS, ROOT_PACKAGE_NAME } from "./config.js";
import { TAG, parseJsdoc } from "./build.js";
import { RECEIPT_SHAPES } from "./missing-rails-call-tags.js";
import { COMMITTED_TS_FILES, walkPackageTsFiles, walkTsFiles } from "./ts-file-walk.js";

export const description = "enforce the @missingRailsCall empty-reason contract";

const PACKAGES_DIR = path.join(ROOT_DIR, "packages");
const JSDOC_BLOCK = /\/\*\*[\s\S]*?\*\//g;

/** Every `.ts` file under each `<packagesDir>/<pkg>/{lib,test}`, sorted for stable output.
 *  The committed population — `*.test.ts` counts, unlike the extractor's
 *  compared population: the contract is about what is committed, not about
 *  what api-compare measures. */
export async function listSourceFiles(packagesDir: string): Promise<string[]> {
  return walkPackageTsFiles(packagesDir, COMMITTED_TS_FILES);
}

/** {@link listSourceFiles} of this repository: a one-gem one's are under its package's own directories. */
export async function repositorySourceFiles(): Promise<string[]> {
  if (ROOT_PACKAGE_NAME === undefined) return listSourceFiles(PACKAGES_DIR);
  const perDir = await Promise.all(
    ROOT_PACKAGE_DIRS.map((dir) => walkTsFiles(path.join(ROOT_DIR, dir), COMMITTED_TS_FILES)),
  );
  return perDir.flat().sort();
}

/** Every receipt tag whose reason opens with a permanence claim. A
 *  `CONVERGEABLE` one names the story that converges it — the story IS the
 *  reason, so a bare `CONVERGEABLE` carries none (RFC 0124). */
const RECEIPT_TAGS = ["@noRailsEquivalent", "@missingRailsCall", "@missingRailsArgs"];
/** A tail carrying no word character — `""`, `"."`, `")"` — is no story id. */
const NAMES_A_STORY_RE = /[A-Za-z0-9]/;

/** Reject a `CONVERGEABLE` receipt that names no story. The line's tail is the
 *  whole receipt, so "bare" is "nothing follows the token on its line". */
export function lintBareConvergeable(fileName: string, text: string): string[] {
  const errors: string[] = [];
  for (const match of text.matchAll(JSDOC_BLOCK)) {
    const comment = match[0];
    if (!RECEIPT_TAGS.some((tag) => comment.includes(tag))) continue;
    const startLine = text.slice(0, match.index).split("\n").length;
    comment.split("\n").forEach((line, i) => {
      const body = line.replace(/^\s*\*?\s?/, "").trimEnd();
      if (!RECEIPT_TAGS.some((tag) => body.includes(tag))) return;
      const tail = body.split("CONVERGEABLE").at(-1) ?? "";
      if (body === tail || NAMES_A_STORY_RE.test(tail)) return;
      errors.push(
        `bare CONVERGEABLE receipt: ${fileName}:${startLine + i} — a CONVERGEABLE ` +
          "receipt names the story that converges it (the story IS the reason). Add the " +
          "story id, or make the claim PERMANENT where a TypeScript shortcoming earns it.",
      );
    });
  }
  return errors;
}

/** The `@noRailsEquivalent` tags of a source file that claim neither `PERMANENT` nor `CONVERGEABLE`. */
export function lintClaimless(fileName: string, text: string): string[] {
  const claimless =
    /^\s*(?:\/\*\*|\*) {0,2}@noRailsEquivalent\b(?!\s+(?:PERMANENT|CONVERGEABLE)\b)/;
  return text.split("\n").flatMap((line, i) => {
    if (!claimless.test(line)) return [];
    return [`@noRailsEquivalent states no claim: ${fileName}:${i + 1}. ${RECEIPT_SHAPES}.`];
  });
}

const RUBY_COMPAT_PROSE_RECEIPTS = 1348;

/** How many `@noRailsEquivalent PERMANENT` receipts of `text` have prose after the token. */
export function proseReceipts(text: string): number {
  const prose = /@noRailsEquivalent PERMANENT\b(?![\s.]*(?:\*\/|\n[\s*]*(?:@|\n|\*\/)))/g;
  return [...text.matchAll(prose)].length;
}

/** Run `parseJsdoc`'s empty-reason check over one file's JSDoc blocks, and
 *  return the resulting error messages. Each block is parsed independently so
 *  one bare tag doesn't hide the rest of the file. */
export function lintFileText(fileName: string, text: string): string[] {
  if (!text.includes(TAG)) return [];
  const errors: string[] = [];
  for (const match of text.matchAll(JSDOC_BLOCK)) {
    const comment = match[0];
    if (!comment.includes(TAG)) continue;
    const startLine = text.slice(0, match.index).split("\n").length;
    try {
      parseJsdoc(comment, { fileName, startLine });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  return errors;
}

export async function main(_argv: string[] = []): Promise<number> {
  const files = await repositorySourceFiles();
  // Sequential: the tree is ~3k files, and fanning every read out at once
  // risks EMFILE for no measurable win (the whole pass is ~1s).
  const errors: string[] = [];
  let prose = 0;
  for (const abs of files) {
    const rel = path.relative(ROOT_DIR, abs);
    const text = await fs.readFile(abs, "utf-8");
    errors.push(...lintFileText(rel, text), ...lintBareConvergeable(rel, text));
    if (/^(?:packages\/[^/]+\/)?lib\//.test(rel)) errors.push(...lintClaimless(rel, text));
    if (rel.startsWith("packages/ruby-compat/lib/")) prose += proseReceipts(text);
  }
  if (ROOT_PACKAGE_NAME === undefined && prose !== RUBY_COMPAT_PROSE_RECEIPTS) {
    errors.push(
      `ruby-compat has ${prose} PERMANENT receipts with prose, not ${RUBY_COMPAT_PROSE_RECEIPTS}: ` +
        "make a new one bare, or lower RUBY_COMPAT_PROSE_RECEIPTS to the count.",
    );
  }
  if (errors.length > 0) {
    for (const error of errors) console.error(`parity:api:reasons: ${error}`);
    console.error(
      `parity:api:reasons: ${errors.length} receipt error(s) — see the empty-reason ` +
        "contract in the tasks repo's archive/trails-docs/infrastructure/api-build-stub-generation-plan.md.",
    );
    return 1;
  }
  console.log(
    `parity:api:reasons: ${files.length} file(s) checked, every ${TAG} carries a reason ` +
      "and every CONVERGEABLE receipt names a story.",
  );
  return 0;
}

async function runAsScript(): Promise<void> {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
  if (path.resolve(self) !== invoked) return;
  process.exit(await main());
}

void runAsScript();
