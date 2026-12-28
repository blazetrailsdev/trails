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

/** `lines` lines of an example file, from the first that starts with `from`, dedented. */
export async function excerpt(file: string, lang: string, from: string, lines: number) {
  const all = (await fs.readFile(path.join(EXAMPLE_ROOT, file), "utf8")).trimEnd().split("\n");
  const start = all.findIndex((l) => l.trimStart().startsWith(from));
  if (start === -1) throw new Error(`${EXAMPLE}/${file} has no line starting ${from}`);
  const indent = all[start].length - all[start].trimStart().length;
  const code = all.slice(start, start + lines).map((l) => l.slice(indent));
  return codeToHtml(code.join("\n"), { lang, theme: "github-dark" });
}
