// A deviation comment that names the story which will converge it is a promise
// nothing checks. `activesupport-json-encoding-time-precision` landed as #5971
// while `message-verifier.test.ts` still asserted the pre-convergence value,
// and the break surfaced only as a red Unit Tests lane on main (#5976).
//
// This module extracts those promises — a story slug sitting in the same
// comment sentence as a forward-looking phrase — so a landed story with a
// still-pending citation fails a test instead of a suite. Markdown prose names
// landed stories the same way, so `.md` under the trails tree is scanned too.

import { readdir, readFile } from "node:fs/promises";
import type { ParityExemptions } from "../packages/parity/lib/config.js";
import path from "node:path";
import { parse as parseYaml } from "yaml";

// Three or more kebab segments: two-segment names collide with ordinary prose
// ("has-one", "type-map") far too often to be worth matching.
const STORY_SLUG = /[a-z0-9]+(?:-[a-z0-9]+){2,}/g;

const PENDING_PHRASE =
  /converged by|converges (when|in|once)|will (be )?converge|deferred to|pending convergence|once .{0,40}lands|until .{0,60}lands|un-?skip once|when that story|fixed by|tracked (by|to|in|here|separately)|known gap|TODO\(/i;

// A `CONVERGEABLE <story-id>` receipt names the story that owns its debt, so
// it is a promise too. Case-sensitive: the receipt token is upper-case, and
// "convergeable" in prose promises nothing.
const RECEIPT_PHRASE = /\bCONVERGEABLE\b/;

const RECEIPT =
  /^(?:\/\*+|\*|\/\/)\s*(?:@[A-Za-z]+\b.*?\bCONVERGEABLE ([a-z0-9][a-z0-9-]*)|CONVERGEABLE ([a-z0-9][a-z0-9-]*)$)/;

const LITERAL = String.raw`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\`(?:[^\`\\]|\\.)*\``;
/** A string literal, or several joined by `+`. */
const LITERALS = new RegExp(`(?:${LITERAL})(?:\\s*\\+\\s*(?:${LITERAL}))*`, "g");
const LITERAL_JOIN = /["'`]\s*\+\s*["'`]/g;
const REASON_RECEIPT = /\bCONVERGEABLE ([a-z0-9]+(?:-[a-z0-9]+)+)/g;

const PROVENANCE_PHRASE = /regression for|\blanded\b|added by|introduced by|ported in/i;

// Frontmatter `status:` of a story file, matched before any body prose.
const STORY_STATUS = /^status:\s*"?([a-z-]+)"?\s*$/m;

const CLOSED_REASON = /^closed-reason: (.+)$/m;

const COMMENT_LINE = /^\s*(?:\/\/|\/\*+|\*)(.*)$/;
const SENTENCE = /(?<=[.;:)])\s+(?=[A-Z(`])|\.\s+/;
const CODE_FENCE = /^\s*(?:```|~~~)/;

const SKIP_DIRS = new Set(["node_modules", "dist", ".git", "vendor", "__snapshots__"]);
const SOURCE_ROOTS = ["packages", "scripts", "eslint"];

const MARKDOWN_SKIP_DIRS = new Set([...SKIP_DIRS, "tasks"]);

// Its test states a stale promise verbatim as a fixture, and the line-based
// scan reads that template literal as a real comment.
const SKIP_FILES = new Set([
  path.join("scripts", "stale-story-references.test.ts"),
  path.join("scripts", "closing-story-references.test.ts"),
]);

const RECEIPT_ROOTS = [...SOURCE_ROOTS, "examples"];
const RECEIPT_FIXTURES = /^packages\/parity\/(?:test|eslint)\//;

/** The files whose `reason` strings receipt a deviation. */
const REASON_FILES =
  /(?:^|\/)(?:parity\.config\.ts|parity\/(?:assertion-receipts\.ts|unscoped\.ts|call-mismatches-exclude\/.+\.json))$/;

export interface StoryReference {
  file: string;
  line: number;
  slug: string;
  /** The citing sentence, which a moved or re-wrapped citation keeps. */
  text: string;
}

interface Block {
  line: number;
  text: string[];
}

/**
 * Story slugs cited as still-pending in `source`'s comments. Contiguous comment
 * lines form one block, and the promise is matched over the whole block: a
 * paragraph routinely states the gap in one sentence and names its story in the
 * next ("… it falls back. Tracked by `X`."), which a sentence-scoped match
 * misses entirely.
 *
 * A `PROVENANCE_PHRASE` sentence is then vetoed per sentence rather than per
 * block, so a block that makes a promise does not drag its own history
 * citations in with it: the match is block-scoped, the exemption stays
 * sentence-scoped. That keeps "Regression for X" legal alongside a promise, and
 * keeps a citation of the story that already landed ("`X` landed (#3874)
 * without closing it") from reading as the promise it disclaims.
 */
export function extractStoryReferences(source: string, file: string): StoryReference[] {
  const blocks: Block[] = [];
  let block: Block | undefined;
  source.split("\n").forEach((line, i) => {
    const match = COMMENT_LINE.exec(line);
    if (!match) {
      block = undefined;
      return;
    }
    if (!block) blocks.push((block = { line: i + 1, text: [] }));
    block.text.push(match[1].trim());
  });
  return blockReferences(blocks, file);
}

/** The story each `CONVERGEABLE <story-id>` receipt in `source` names, by its own line. */
export function extractReceipts(source: string, file: string): StoryReference[] {
  return source.split("\n").flatMap((line, i) => {
    const text = line.trim();
    const match = RECEIPT.exec(text);
    const slug = match?.[1] ?? match?.[2];
    return slug === undefined ? [] : [{ file, line: i + 1, slug, text }];
  });
}

/**
 * The story each `CONVERGEABLE <story-id>` in a string of `source` names, by
 * the id's own line. A story id has a hyphen, so prose about the word, like
 * "a CONVERGEABLE receipt", names none.
 */
export function extractReasonReceipts(source: string, file: string): StoryReference[] {
  return [...source.matchAll(LITERALS)].flatMap((literal) => {
    const text = literal[0].replace(LITERAL_JOIN, "").slice(1, -1);
    return [...text.matchAll(REASON_RECEIPT)].map(([receipt, slug]) => {
      const at = Math.max(literal[0].indexOf(receipt), literal[0].indexOf(slug));
      const line = source.slice(0, literal.index + Math.max(at, 0)).split("\n").length;
      return { file, line, slug, text: receipt };
    });
  });
}

/**
 * The same promises in markdown prose. Every line is prose, so a block is a
 * paragraph — blank-line separated — rather than a run of comment lines, and
 * fenced code is skipped so an example comment quoted in a fence is not read
 * as a real promise.
 */
export function extractMarkdownStoryReferences(source: string, file: string): StoryReference[] {
  const blocks: Block[] = [];
  let block: Block | undefined;
  let fenced = false;
  source.split("\n").forEach((line, i) => {
    if (CODE_FENCE.test(line)) {
      fenced = !fenced;
      block = undefined;
      return;
    }
    if (fenced || line.trim() === "") {
      block = undefined;
      return;
    }
    if (!block) blocks.push((block = { line: i + 1, text: [] }));
    block.text.push(line.trim());
  });
  return blockReferences(blocks, file);
}

/**
 * The pending citations in each block: the promise is matched over the whole
 * block, and a `PROVENANCE_PHRASE` sentence is then vetoed per sentence.
 */
function blockReferences(blocks: readonly Block[], file: string): StoryReference[] {
  const refs: StoryReference[] = [];
  for (const block of blocks) {
    const text = block.text.join(" ");
    if (!PENDING_PHRASE.test(text) && !RECEIPT_PHRASE.test(text)) continue;
    for (const sentence of text.split(SENTENCE)) {
      if (PROVENANCE_PHRASE.test(sentence)) continue;
      for (const slug of new Set(sentence.match(STORY_SLUG) ?? [])) {
        refs.push({ file, line: block.line, slug, text: sentence });
      }
    }
  }
  return refs;
}

const isSource = (name: string): boolean => name.endsWith(".ts") || name.endsWith(".mjs");

/** Repo-relative `.ts`/`.mjs` paths under `dir`, or of the names `accepts` takes. */
export async function collectSourceFiles(
  root: string,
  dir = root,
  acc: string[] = [],
  accepts = isSource,
): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await collectSourceFiles(root, abs, acc, accepts);
    } else if (accepts(entry.name)) {
      acc.push(path.relative(root, abs));
    }
  }
  return acc;
}

/**
 * Repo-relative `.md` paths under `dir` — the trails tree only. `tasks/` is a
 * checkout of the tasks repo (a symlink in agent worktrees, so it is never
 * walked as a directory anyway; the name is excluded so a plain checkout
 * behaves the same way) whose story files legitimately cite landed stories as
 * dependencies and provenance.
 */
export async function collectMarkdownFiles(
  root: string,
  dir = root,
  acc: string[] = [],
): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(root, abs);
    if (entry.isDirectory()) {
      if (!MARKDOWN_SKIP_DIRS.has(entry.name)) await collectMarkdownFiles(root, abs, acc);
    } else if (entry.name.endsWith(".md")) {
      acc.push(rel);
    }
  }
  return acc;
}

/**
 * The citations of one file at a commit, by the scan `scanStoryReferences`
 * gives its path; none for a path that scan does not read.
 */
export function extractFileReferences(source: string, file: string): StoryReference[] {
  const segments = file.split("/");
  const dirs = segments.slice(0, -1);
  if (file.endsWith(".md"))
    return dirs.some((dir) => MARKDOWN_SKIP_DIRS.has(dir))
      ? []
      : extractMarkdownStoryReferences(source, file);
  const scanned =
    /\.(ts|mjs)$/.test(file) &&
    SOURCE_ROOTS.includes(segments[0]) &&
    !dirs.some((dir) => SKIP_DIRS.has(dir)) &&
    !SKIP_FILES.has(file);
  return scanned ? extractStoryReferences(source, file) : [];
}

/**
 * The `refs` that `base` does not already hold. Each base citation excuses one:
 * the same sentence in the same file, then the same sentence in another file (a
 * move), then the same story in the same file (a reworded sentence).
 */
export function addedReferences(
  refs: readonly StoryReference[],
  base: readonly StoryReference[],
): StoryReference[] {
  let added = [...refs];
  const unclaimed = new Set(base);
  for (const same of [
    (a: StoryReference, b: StoryReference) => a.file === b.file && a.text === b.text,
    (a: StoryReference, b: StoryReference) => a.text === b.text,
    (a: StoryReference, b: StoryReference) => a.file === b.file,
  ])
    added = added.filter((ref) => {
      const match = [...unclaimed].find((old) => old.slug === ref.slug && same(ref, old));
      if (match) unclaimed.delete(match);
      return !match;
    });
  return added;
}

/** `file:line`, then the cited story, its status and why it closed. */
export function describeStale(ref: StoryReference, stories: readonly IndexStory[]): string {
  const story = stories.find(({ id }) => id === ref.slug);
  if (story === undefined) return `${ref.file}:${ref.line} cites ${ref.slug}, which names no story`;
  const reason = story.closedReason ? `: ${story.closedReason}` : "";
  return `${ref.file}:${ref.line} cites ${ref.slug}, which is ${story.status}${reason}`;
}

/** The receipts of one file at a commit; none for a path {@link scanReceipts} does not read. */
export function extractFileReceipts(source: string, file: string): StoryReference[] {
  const segments = file.split("/");
  const read =
    [...RECEIPT_ROOTS, "parity"].includes(segments[0]) &&
    !segments.slice(0, -1).some((dir) => SKIP_DIRS.has(dir)) &&
    !SKIP_FILES.has(file) &&
    !RECEIPT_FIXTURES.test(file);
  if (!read) return [];
  return [
    ...(isSource(file) && segments[0] !== "parity" ? extractReceipts(source, file) : []),
    ...(REASON_FILES.test(file) ? extractReasonReceipts(source, file) : []),
  ];
}

/** Every receipt in the source roots, the example apps and the parity registers. */
export async function scanReceipts(repoRoot: string): Promise<StoryReference[]> {
  const refs: StoryReference[] = [];
  const accepts = (name: string): boolean => isSource(name) || name.endsWith(".json");
  for (const root of [...RECEIPT_ROOTS, "parity"]) {
    const files = await collectSourceFiles(repoRoot, path.join(repoRoot, root), [], accepts);
    for (const file of files.filter((f) => isSource(f) || REASON_FILES.test(f))) {
      refs.push(...extractFileReceipts(await readFile(path.join(repoRoot, file), "utf8"), file));
    }
  }
  return refs;
}

/** Every pending citation in the source roots this check covers. */
export async function scanStoryReferences(repoRoot: string): Promise<StoryReference[]> {
  const refs: StoryReference[] = [];
  for (const root of SOURCE_ROOTS) {
    for (const file of await collectSourceFiles(repoRoot, path.join(repoRoot, root))) {
      if (SKIP_FILES.has(file)) continue;
      refs.push(...extractStoryReferences(await readFile(path.join(repoRoot, file), "utf8"), file));
    }
  }
  for (const file of await collectMarkdownFiles(repoRoot)) {
    refs.push(
      ...extractMarkdownStoryReferences(await readFile(path.join(repoRoot, file), "utf8"), file),
    );
  }
  return refs;
}

/**
 * The exemption receipts whose story has landed or does not exist, as
 * `<gate>.<unit> <story-id>`. They are string values, so the comment scan
 * above never reads them.
 */
export function staleExemptions(
  exempt: ParityExemptions,
  stories: readonly IndexStory[],
): string[] {
  const statuses = new Map(stories.map((story) => [story.id, story.status]));
  return Object.entries(exempt).flatMap(([gate, units]) =>
    Object.entries(units).flatMap(([unit, receipt]) => {
      if (receipt === "PERMANENT") return [];
      const id = receipt.slice("CONVERGEABLE ".length);
      const status = statuses.get(id);
      const pending = status !== undefined && status !== "done" && status !== "closed";
      return pending ? [] : [`${gate}.${unit} ${id}`];
    }),
  );
}

export interface IndexStory {
  id: string;
  status: string;
  closedReason?: string;
}

/**
 * Every story's own status, read from the frontmatter under
 * `<tasksDir>/rfcs/*\/stories/*.md`. The tracked markdown is the source of
 * truth: `index.json` is a gitignored cache, absent in a fresh checkout, and
 * the status it serves is demoted to the RFC's whenever that RFC is closed —
 * which would hide a landed story behind an RFC-level state. Throws when
 * `tasksDir` holds no stories, so a missing tasks checkout reds this check
 * rather than silently retiring it.
 */
export async function loadStories(tasksDir: string): Promise<IndexStory[]> {
  const stories: IndexStory[] = [];
  const rfcsDir = path.join(tasksDir, "rfcs");
  let rfcs: string[];
  try {
    rfcs = await readdir(rfcsDir);
  } catch {
    throw new Error(`no tasks checkout at ${tasksDir} — cannot resolve story statuses`);
  }
  for (const rfc of rfcs) {
    const dir = path.join(rfcsDir, rfc, "stories");
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.endsWith(".md")) continue;
      const text = await readFile(path.join(dir, entry), "utf8");
      const status = STORY_STATUS.exec(text)?.[1];
      if (!status) continue;
      const reason = status === "closed" ? CLOSED_REASON.exec(text)?.[1] : undefined;
      const closedReason = reason && (parseYaml(reason) as string | null);
      stories.push({ id: entry.slice(0, -3), status, ...(closedReason ? { closedReason } : {}) });
    }
  }
  if (stories.length === 0) {
    throw new Error(`no stories under ${rfcsDir} — cannot resolve story statuses`);
  }
  return stories;
}

/**
 * The citations whose story has already landed. A slug no story claims is not a
 * story reference at all (kebab file names, Rails option names), so it is never
 * a finding.
 */
export function staleStoryReferences(
  refs: readonly StoryReference[],
  stories: readonly IndexStory[],
): StoryReference[] {
  const byId = new Map(stories.map((story) => [story.id, story]));
  return refs.filter((ref) => {
    const status = byId.get(ref.slug)?.status;
    return status === "done" || status === "closed";
  });
}

/** The `receipts` whose id names no story: a typo, or a slug the tasks repo renamed. */
export function unresolvedReceipts(
  receipts: readonly StoryReference[],
  stories: readonly IndexStory[],
): StoryReference[] {
  const ids = new Set(stories.map((story) => story.id));
  return receipts.filter((ref) => !ids.has(ref.slug));
}
