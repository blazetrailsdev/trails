import { codeToHtml } from "shiki";

import * as fs from "fs/promises";
import * as path from "path";

import { REPO_ROOT } from "#lib/parity.ts";

export const EXAMPLE = "examples/homepage";
export const EXAMPLE_ROOT = path.join(REPO_ROOT, EXAMPLE);
const HERO = path.join(EXAMPLE_ROOT, "hero");

/** A `hero/` scratch edit, with the compiler error `errors.json` holds for it drawn at its line. */
export async function heroPane(file: string, source: string, lang: string) {
  const errors: Record<string, string> = JSON.parse(
    await fs.readFile(path.join(HERO, "errors.json"), "utf8"),
  );
  const error = errors[file];
  const [, line, col] = /\((\d+),(\d+)\): /.exec(error)!;
  const [, name] = /'([^']+)' does not exist/.exec(error)!;
  const code = (await fs.readFile(path.join(HERO, source), "utf8")).trimEnd();
  const from = Number(col) - 1;
  return withError(code, lang, Number(line), from, from + name.length, error);
}

function withError(
  code: string,
  lang: string,
  line: number,
  from: number,
  to: number,
  message: string,
) {
  return codeToHtml(code, {
    lang,
    theme: "github-dark",
    decorations: [
      {
        start: { line: line - 1, character: from },
        end: { line: line - 1, character: to },
        properties: { class: "squiggle" },
      },
    ],
    transformers: [
      {
        line(node, n) {
          if (n === line) {
            node.children.push({
              type: "element",
              tagName: "span",
              properties: { class: "tip" },
              children: [{ type: "text", value: message }],
            });
          }
        },
      },
    ],
  });
}

/**
 * An example file from the line starting with `from` through the first line, from
 * there on, at its indentation starting with `to`, dedented, with each `mark`
 * highlighted. Throws when any of them is gone.
 */
export async function excerpt(file: string, lang: string, from: string, to: string, mark = "") {
  const all = (await fs.readFile(path.join(EXAMPLE_ROOT, file), "utf8")).trimEnd().split("\n");
  const start = all.findIndex((l) => l.trimStart().startsWith(from));
  if (start === -1) throw new Error(`${EXAMPLE}/${file} has no line starting ${from}`);
  const indent = all[start].length - all[start].trimStart().length;
  const end = all.findIndex((l, i) => i >= start && l.startsWith(" ".repeat(indent) + to));
  if (end === -1) throw new Error(`${EXAMPLE}/${file} has no line starting ${to} after ${from}`);
  const code = all
    .slice(start, end + 1)
    .map((l) => l.slice(indent))
    .join("\n");
  const marks = mark === "" ? [] : [...code.matchAll(new RegExp(RegExp.escape(mark), "g"))];
  if (mark !== "" && marks.length === 0) {
    throw new Error(`${EXAMPLE}/${file} has no ${mark} between ${from} and ${to}`);
  }
  return codeToHtml(code, {
    lang,
    theme: "github-dark",
    decorations: marks.map((m) => ({
      start: m.index,
      end: m.index + mark.length,
      properties: { class: "mark" },
    })),
  });
}
