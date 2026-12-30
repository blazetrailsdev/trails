import { execFileSync } from "child_process";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import * as path from "path";
import * as ts from "typescript/ast";
import { createFileSystemLayer } from "typescript/fs";
import { tsApi } from "./parse-source.js";
import { lineLeadingTag } from "../eslint/jsdoc-tag-line.mjs";
import { DIRECTIVE_RE, KEPT_TAG_NAMES } from "../eslint/no-freeform-comments.mjs";
import { isReleaseVersion } from "./release-version.js";

const SOURCE_RE = /\.[mc]?tsx?$/;
const MARKDOWN_RE = /\.md$/;
const READABLE_RE = /\.[mc]?tsx?$|(^|\/)package\.json$/;
const KEPT_TAG_RE = new RegExp(`@(?:${KEPT_TAG_NAMES})\\b`, "u");

const READ_RE = /^\s*\/\/\/\s*<|\bfrom\s+["']|\.js["']|\bclasspaths\.set\(/mu;

const REWRITTEN_NAME_RE = /\.generated\.ts$/;
const REWRITTEN_TEXT = '"@blazetrails/ruby-compat/classpath"';

const CITATION_RE = /(?:[\w.-]+\/)*[\w.-]+\.md`?(?:,\s*§?|\s*§)\s*"[^"@]+"/gu;
const FRAME_RE = /^\s*(?:\*(?!\/)|\/\/)\s*/u;

function holdsDirective(line: string): boolean {
  return DIRECTIVE_RE.test(line.replace(/^\s*\/[/*]/u, ""));
}

function opensRun(line: string, previous: string): boolean {
  const body = line.replace(FRAME_RE, "");
  return (
    body === line ||
    body === "" ||
    previous.replace(FRAME_RE, "").trim() === "" ||
    /\*\/\s*$/u.test(previous) ||
    lineLeadingTag(line) !== null ||
    holdsDirective(line)
  );
}

function withoutCitations(run: readonly string[]): string {
  const text = [run[0], ...run.slice(1).map((line) => line.replace(FRAME_RE, ""))].join("\n");
  if (text.includes("MOVED-BY-SHORT-NAME:")) return run.join("\n");
  let out = "";
  let end = 0;
  for (const match of text.matchAll(CITATION_RE)) {
    if (holdsDirective(match[0])) continue;
    const before = text.slice(end, match.index).replace(/\s+([(`]*)$/u, " $1");
    out += `${end === 0 ? before : before.replace(/\s*\n\s*/gu, " ")}\0`;
    end = match.index + match[0].length;
  }
  return end === 0 ? run.join("\n") : out + text.slice(end).replace(/\s*\n\s*/gu, " ");
}

function citationFree(gap: string): string {
  const runs: string[][] = [];
  let previous = "";
  for (const line of gap.split("\n")) {
    if (runs.length === 0 || opensRun(line, previous)) runs.push([line]);
    else runs.at(-1)!.push(line);
    previous = line;
  }
  return runs.map(withoutCitations).join("\n");
}

function commentFree(gap: string): string | null {
  const lines = gap.split("\n");
  if (lines.length < 2) return null;
  if (KEPT_TAG_RE.test(gap) || READ_RE.test(gap) || lines.some(holdsDirective)) return null;
  if (!lines.slice(1, -1).every((line) => /^\s*(?:\/\/|\/?\*|$)/u.test(line))) return null;
  return `${lines[0]}\n${lines.at(-1)}`;
}

function listPositions(node: ts.Node, out: Set<number>): Set<number> {
  const list =
    ts.isSourceFile(node) ||
    ts.isBlock(node) ||
    ts.isModuleBlock(node) ||
    ts.isCaseOrDefaultClause(node)
      ? node.statements
      : ts.isClassLikeDeclaration(node)
        ? node.members
        : undefined;
  if (list !== undefined) {
    for (const item of list) out.add(item.pos);
    out.add(list.end);
  }
  node.forEachChild((child) => void listPositions(child, out));
  return out;
}

/** The AST of `text`, or null when it does not parse: only a program lists parse errors. */
function parsedSource(file: string, text: string): ts.SourceFile | null {
  const snapshot = tsApi().createSnapshot({
    fileSystem: createFileSystemLayer([[file, text]]),
    createPrograms: [
      { rootFiles: [file], compilerOptions: { noLib: true, noResolve: true, types: [] } },
    ],
  });
  try {
    const [program] = snapshot.operation.createdPrograms;
    return program.getSyntacticDiagnostics(file).length > 0 ? null : program.getSourceFile(file)!;
  } finally {
    snapshot.dispose();
  }
}

/**
 * What the comparison gates can read of `text`, or null when it does not parse:
 * every token and all the text between two tokens, less
 *
 *   - the file and heading of a Markdown citation, and the line wrapping after it;
 *   - a comment on lines of its own, between two statements or class members,
 *     in a run that holds no kept tag, no directive and no text a gate greps for.
 *
 * A comment anywhere else stays, because gates read it: `extract-ts-api.ts`
 * takes `getText()` of expressions and types, `lint-unexported.ts` splits an
 * export list on commas, and `underPermanentSkip` (`extract-ts-core.ts`) reads
 * the physical lines above a test.
 */
export function fingerprint(file: string, text: string): string | null {
  const source = parsedSource(path.resolve(file), text);
  if (source === null) return null;
  const rewritten = REWRITTEN_NAME_RE.test(file) || text.includes(REWRITTEN_TEXT);
  const free = rewritten ? new Set<number>() : listPositions(source, new Set());
  const out: string[] = [];
  let end = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isJSDoc(node)) return;
    if (!ts.isToken(node)) return node.getChildren(source).forEach(visit);
    const start = node.getStart(source, false);
    const gap = text.slice(end, start);
    out.push(
      (free.has(end) ? commentFree(end === 0 ? `\n${gap}` : gap) : null) ?? citationFree(gap),
    );
    out.push(text.slice(start, node.end));
    end = node.end;
  };
  visit(source);
  return JSON.stringify(out);
}

/** Whether no gate can see the change of `file` from `before` to `after`, null where it is absent. */
export function isInert(file: string, before: string | null, after: string | null): boolean {
  if (MARKDOWN_RE.test(file) || isReleaseVersion(file, before, after)) return true;
  if (!SOURCE_RE.test(file) || before === null || after === null) return false;
  const was = fingerprint(file, before);
  return was !== null && was === fingerprint(file, after);
}

export interface Changes {
  /** Every path that differs, a rename being the path it left and the one it took. */
  files: string[];
  inert: Set<string>;
  /**
   * The changed tree with each inert change undone, so its objects are those of the base,
   * and each other modified source file held as a blob of its `fingerprint()`.
   */
  tree: string;
}

const FILE_MODES = new Set(["100644", "100755"]);

function blobs(shas: readonly string[], cwd: string): Map<string, string> {
  const out = new Map<string, string>();
  if (shas.length === 0) return out;
  const input = shas.map((sha) => `${sha}\n`).join("");
  const bytes = execFileSync("git", ["cat-file", "--batch"], { cwd, input, maxBuffer: 1 << 30 });
  let at = 0;
  for (const sha of shas) {
    const start = bytes.indexOf("\n", at) + 1;
    const header = bytes.toString("utf8", at, start).trim();
    const [, type, length] = header.split(" ");
    if (type !== "blob") throw new Error(`git cat-file: expected a blob, got "${header}"`);
    const size = Number(length);
    out.set(sha, bytes.toString("utf8", start, start + size));
    at = start + size + 1;
  }
  return out;
}

type GitOptions = { input?: string; env?: NodeJS.ProcessEnv };

const gitIn =
  (cwd: string) =>
  (args: string[], opts: GitOptions = {}): string =>
    execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 30, ...opts });

/** The files `tree` changes from `base` and which are inert, with the rows and blobs read for them. */
export function changedFiles(base: string, tree: string, cwd: string) {
  const args = ["diff", "--raw", "--no-abbrev", "--no-renames", "-z", base, tree];
  const fields = gitIn(cwd)(args).split("\0");
  const rows = fields.flatMap((field, i) => {
    if (i % 2 === 1 || fields[i + 1] === undefined) return [];
    const [oldMode, newMode, was, now] = field.slice(1).split(" ");
    const file = fields[i + 1];
    const readable = oldMode === newMode && FILE_MODES.has(oldMode) && READABLE_RE.test(file);
    const added = oldMode === "000000" && FILE_MODES.has(newMode) && SOURCE_RE.test(file);
    return [{ file, oldMode, newMode, was, now, readable, added }];
  });
  const text = blobs(
    [...new Set(rows.flatMap((r) => (r.readable ? [r.was, r.now] : r.added ? [r.now] : [])))],
    cwd,
  );
  const inert = rows
    .filter((r) => isInert(r.file, text.get(r.was) ?? null, text.get(r.now) ?? null))
    .map((r) => r.file);
  return { files: rows.map((r) => r.file), inert: new Set(inert), rows, text };
}

/** The changes `tree` makes to `base`. */
export function changesBetween(base: string, tree: string, cwd: string): Changes {
  const git = gitIn(cwd);
  const { files, inert, rows, text } = changedFiles(base, tree, cwd);
  const out = { files, inert, tree };
  const held = rows.flatMap((r) => {
    if (inert.has(r.file) || !(r.readable || r.added) || !SOURCE_RE.test(r.file)) return [];
    const now = text.get(r.now);
    const print = now === undefined ? null : fingerprint(r.file, now);
    if (print === null) return [];
    const sha = git(["hash-object", "-w", "--stdin"], { input: print }).trim();
    return [{ ...r, oldMode: r.newMode, was: sha }];
  });
  const index = [...rows.filter((r) => inert.has(r.file)), ...held];
  if (index.length === 0) return out;
  const dir = mkdtempSync(path.join(tmpdir(), "parity-inert-"));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, "index") };
    const input = index.map((r) => `${r.oldMode} ${r.was}\t${r.file}\0`).join("");
    git(["read-tree", tree], { env });
    git(["update-index", "-z", "--index-info"], { env, input });
    return { ...out, tree: git(["write-tree"], { env }).trim() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
