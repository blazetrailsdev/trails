#!/usr/bin/env -S pnpm exec tsx
/**
 * parity:api:detached — flag JSDoc blocks whose api-compare-significant tags
 * (`@internal`, `@noRailsEquivalent`) are detached from the declaration they
 * were written for.
 *
 * `hasInternalJsDocTag` / `noRailsEquivalentReason` (extract-ts-api.ts) read
 * whatever TypeScript *bound* to a declaration. When a node lands between a
 * tag block and its declaration, the tag silently stops applying to that
 * declaration — the member reads as unjustified public surface, or the tag
 * lands on a neighbour and excuses surface it was never written for. Both
 * outcomes look exactly like "no tag was written", so nothing else reports
 * them. This lint checks the *textual* shape instead of trusting the binding.
 *
 * Two shapes are reported:
 *
 *   - `separated` — something other than whitespace (a `//` comment, a
 *     non-JSDoc block comment, a directive) sits between the tag block and the
 *     start of the declaration TypeScript bound it to. Consecutive JSDoc
 *     blocks on one declaration are NOT this shape: TypeScript merges their
 *     tags, so both still apply.
 *   - `unbound` — the block carries a significant tag but TypeScript bound it
 *     to no node at all (e.g. it trails the last statement of a file). The tag
 *     is inert.
 *
 * Two narrower variants are deliberately NOT reported:
 *
 *   - The *insertion* case that motivated this lint (RFC 0080): a new
 *     declaration inserted between a block and the declaration it documented,
 *     so the block now binds to the inserted one. It is textually
 *     indistinguishable from an ordinary doc comment on the inserted
 *     declaration — the only evidence is the diff, not the tree — so it is a
 *     review-time concern, not a lint-time one. What this lint does cover is
 *     the same defect whenever the inserted node is not itself a declaration.
 *   - A block bound to a non-declaration node (an `if`, a `return`). The tag
 *     is inert there too, but JSDoc on statements is legitimate prose in this
 *     tree and flagging it would be noise.
 *
 * Population: every `.ts` file under `packages/<pkg>/src` — the set
 * `parity:api:reasons` checks, where a tag has api-compare meaning — plus every `.ts`
 * under `scripts/`, where the motivating defect actually lived (PR 5654, in
 * `extract-ts-api.ts`). The api-compare tooling tags its own helpers
 * `@internal`, and a detached block there misleads a reader just the same.
 * `*.test.ts` is included (a detached tag misleads a reader wherever it sits),
 * so a block quoted inside a string or template literal has to be excluded
 * explicitly; see `isCommentPosition`.
 *
 * Usage:
 *   pnpm parity:api:detached
 *
 * Hard rules: no node:* imports, no process.* outside the CLI entry guard.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import * as ts from "typescript-5";
import { ROOT_DIR, ROOT_PACKAGE_NAME, packageSrcDir } from "./config.js";
import { scopeOf } from "./scope.js";
import { isLineLeadingJsDocTag } from "./extract-ts-api.js";
import { listSourceFiles, repositorySourceFiles } from "./lint-missing-rails-call-reasons.js";
import { COMMITTED_TS_FILES, walkTsFiles } from "./ts-file-walk.js";
import { TOOLING_PACKAGES } from "../tooling-packages.js";

export const description =
  "flag JSDoc blocks whose significant tags are detached from their declaration";

const PACKAGES_DIR = path.join(ROOT_DIR, "packages");
const SCRIPTS_DIR = path.join(ROOT_DIR, "scripts");
const SIGNIFICANT_TAGS = new Set(["internal", "noRailsEquivalent"]);
const JSDOC_BLOCK = /\/\*\*[\s\S]*?\*\//g;

/** The files this lint reads: both trees, sorted for stable output. Both are
 *  the committed population — `listSourceFiles` is packages-shaped
 *  (`<packagesDir>/<pkg>/src`), so `scripts/`, which has no `<pkg>/src` layer,
 *  is walked flat instead, as is each tooling package `listSourceFiles`
 *  leaves out. */
export async function listLintedFiles(packagesDir: string, scriptsDir: string): Promise<string[]> {
  const [packageFiles, scriptFiles, ...toolingFiles] = await Promise.all([
    listSourceFiles(packagesDir),
    walkTsFiles(scriptsDir, COMMITTED_TS_FILES),
    ...[...TOOLING_PACKAGES].map((pkg) =>
      walkTsFiles(path.join(packagesDir, pkg), COMMITTED_TS_FILES),
    ),
  ]);
  return [...packageFiles, ...scriptFiles, ...toolingFiles.flat()].sort();
}

export interface Detachment {
  file: string;
  line: number;
  tags: string[];
  kind: "separated" | "unbound";
  detail: string;
}

function significantTags(block: ts.JSDoc): string[] {
  return (block.tags ?? [])
    .filter((tag) => isLineLeadingJsDocTag(tag))
    .map((tag) => tag.tagName.text)
    .filter((name) => SIGNIFICANT_TAGS.has(name));
}

interface BoundBlock {
  node: ts.Node;
  block: ts.JSDoc;
  siblings: ts.JSDoc[];
}

/** Every JSDoc block TypeScript bound to a node, keyed by the offset of its
 *  `/**` (a JSDoc node's `pos` starts at the preceding node's end, not at the
 *  comment). Recorded outermost-first so a `VariableStatement` wins over the
 *  `VariableDeclaration` that repeats its blocks. A block bound to the
 *  end-of-file token is deliberately left out: it documents nothing, and the
 *  unbound pass reports it. */
function boundBlocks(sourceFile: ts.SourceFile, text: string): Map<number, BoundBlock> {
  const bound = new Map<number, BoundBlock>();
  const visit = (node: ts.Node) => {
    const siblings = (node as { jsDoc?: ts.JSDoc[] }).jsDoc;
    if (siblings && node.kind !== ts.SyntaxKind.EndOfFileToken) {
      for (const block of siblings) {
        const start = text.indexOf("/**", block.pos);
        if (start !== -1 && !bound.has(start)) bound.set(start, { node, block, siblings });
      }
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sourceFile, visit);
  return bound;
}

/** True when `pos` falls in a token's leading trivia — i.e. it really is a
 *  comment, and not a `/**` sequence inside a string or template literal (test
 *  fixtures quote these blocks, and an unbound match there is not a defect). */
function isCommentPosition(sourceFile: ts.SourceFile, pos: number): boolean {
  let node: ts.Node = sourceFile;
  for (;;) {
    // JSDoc nodes appear among a token's children and start AT the comment,
    // which would read as "inside a token" — descend past them.
    const child = node
      .getChildren(sourceFile)
      .find((c) => !ts.isJSDoc(c) && pos >= c.pos && pos < c.end);
    if (!child) break;
    node = child;
  }
  return pos < node.getStart(sourceFile);
}

/** The bound declaration's name, for the report. A `VariableStatement` holds
 *  the JSDoc but its declaration holds the name, hence the descent. */
function describe(node: ts.Node): string {
  const named = ts.isVariableStatement(node) ? node.declarationList.declarations[0] : node;
  const name = (named as { name?: ts.Node }).name;
  return name && ts.isIdentifier(name) ? name.text : "the code below";
}

export function lintFileText(fileName: string, text: string): Detachment[] {
  if (![...SIGNIFICANT_TAGS].some((tag) => text.includes(`@${tag}`))) return [];
  const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.ESNext, true);
  const bound = boundBlocks(sourceFile, text);
  const lineOf = (pos: number) => sourceFile.getLineAndCharacterOfPosition(pos).line + 1;
  const found: Detachment[] = [];

  for (const [start, { node, block, siblings }] of bound) {
    const tags = significantTags(block);
    if (tags.length === 0) continue;
    // The next sibling JSDoc block bounds the gap: TypeScript merges the tags
    // of consecutive blocks, so an intervening one is not a detachment.
    const next = siblings.find((candidate) => candidate.pos >= block.end);
    const gapEnd = next ? text.indexOf("/**", next.pos) : node.getStart(sourceFile);
    const gap = text.slice(block.end, gapEnd);
    if (gap.trim() === "") continue;
    found.push({
      file: fileName,
      line: lineOf(start),
      tags,
      kind: "separated",
      detail: `${gap.trim().split("\n")[0].slice(0, 60)} … separates it from \`${describe(node)}\``,
    });
  }

  for (const match of text.matchAll(JSDOC_BLOCK)) {
    if (bound.has(match.index)) continue;
    const tags = [...SIGNIFICANT_TAGS].filter((tag) =>
      new RegExp(`(^|[\\s*])@${tag}\\b`).test(match[0]),
    );
    if (tags.length === 0) continue;
    if (!isCommentPosition(sourceFile, match.index)) continue;
    found.push({
      file: fileName,
      line: lineOf(match.index),
      tags,
      kind: "unbound",
      detail: "bound to no declaration — the tag is inert",
    });
  }

  return found.sort((a, b) => a.line - b.line);
}

/** `scope` narrows the pass to one package's src tree: a detachment is a
 *  property of the file it sits in, so the scoped answer is the whole answer
 *  for that package. */
export async function main(argv: string[] = []): Promise<number> {
  const scope = scopeOf(argv);
  const files =
    scope === null
      ? ROOT_PACKAGE_NAME === undefined
        ? await listLintedFiles(PACKAGES_DIR, SCRIPTS_DIR)
        : await repositorySourceFiles()
      : (await walkTsFiles(packageSrcDir(scope), COMMITTED_TS_FILES)).sort();
  const found: Detachment[] = [];
  for (const abs of files) {
    found.push(...lintFileText(path.relative(ROOT_DIR, abs), await fs.readFile(abs, "utf-8")));
  }
  if (found.length > 0) {
    for (const d of found) {
      console.error(
        `parity:api:detached: ${d.file}:${d.line} — @${d.tags.join(", @")} ${d.kind}: ${d.detail}`,
      );
    }
    console.error(
      `parity:api:detached: ${found.length} detached tag block(s) — move the block flush against ` +
        "the declaration it documents, or the tag does not apply to it.",
    );
    return 1;
  }
  console.log(`parity:api:detached: ${files.length} file(s) checked, no detached tag blocks.`);
  return 0;
}

async function runAsScript(): Promise<void> {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
  if (path.resolve(self) !== invoked) return;
  process.exit(await main(process.argv.slice(2)));
}

void runAsScript();
