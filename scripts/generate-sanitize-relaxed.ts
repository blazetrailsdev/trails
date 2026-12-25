import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), "../..");
export const SRC = join(REPO_ROOT, "vendor/sanitize/v7.0.4/lib/sanitize/config/relaxed.rb");
export const OUT = join(REPO_ROOT, "packages/sanitize/lib/config/relaxed.ts");

const WIDTH = 100;

function wordList(words: string[], column: number, indent: string): string {
  const quoted = words.map((word) => JSON.stringify(word));
  const inline = `[${quoted.join(", ")}]`;
  if (column + inline.length < WIDTH) return inline;
  const lines: string[] = [];
  let line = "";
  for (const word of quoted) {
    if (line !== "" && `${indent}  ${line} ${word},`.length > WIDTH) {
      lines.push(line);
      line = "";
    }
    line += `${line === "" ? "" : " "}${word},`;
  }
  return `[\n${[...lines, line].map((l) => `${indent}  ${l}`).join("\n")}\n${indent}]`;
}

/** Translates `relaxed.rb` into its TS module. A Symbol value or key of an allowlist keeps its colon. */
export function translate(source: string): string {
  const body = /RELAXED = freeze_config\(\n([\s\S]*?)\n {4}\)\n/.exec(source)?.[1];
  if (body === undefined) throw new Error(`no RELAXED constant in ${SRC}`);
  const translated = body
    .replace(/^ {4}/gm, "")
    .replace(/^( *)(\w+): /gm, (_, indent: string, key: string) => {
      return `${indent}${key.replace(/_(\w)/g, (__, c: string) => c.toUpperCase())}: `;
    })
    .replace(/BASIC\[:elements\] \+ (%w\[[^\]]*\])/, "BASIC.elements.concat($1)")
    .replace(
      /merge\(BASIC\[:(\w+)\],\n([^()]*)\)/g,
      (_, key: string, pairs: string) =>
        `Config.merge(BASIC.${key}, {\n${pairs},\n  }) as (typeof RELAXED)["${key}"]`,
    )
    .replace(/:(\w+) => /g, '":$1" => ')
    .replace(/, :(\w+)\]/g, ', ":$1"]')
    .replace(/"([a-z]\w*)" => /g, "$1: ")
    .replace(/ => /g, ": ")
    .replace(/\{(\w.*?)\}/g, "{ $1 }")
    .replace(/%w\[([^\]]*)\]/g, (_, words: string, offset: number, whole: string) => {
      const start = whole.lastIndexOf("\n", offset) + 1;
      const indent = /^ */.exec(whole.slice(start))![0];
      return wordList(words.trim().split(/\s+/), offset - start, indent);
    })
    .replace(/([\]}])$/gm, "$1,")
    .replace(/,+$/gm, ",");

  return `import { constSet } from "@blazetrails/ruby-compat/include";

import { Config } from "../config.js";
import { BASIC } from "./basic.js";

declare module "../config.js" {
  namespace Config {
    let RELAXED: typeof import("./relaxed.js").RELAXED;
  }
}

// prettier-ignore
export const RELAXED: {
  readonly elements: readonly string[];
  readonly allowDoctype: boolean;
  readonly attributes: Readonly<Record<string, readonly string[] | ReadonlySet<string>>>;
  readonly protocols: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
  readonly css: {
    readonly allowComments: boolean;
    readonly allowHacks: boolean;
    readonly atRulesWithProperties: readonly string[];
    readonly atRulesWithStyles: readonly string[];
    readonly properties: readonly string[];
    readonly protocols: readonly string[];
  };
} = Config.freezeConfig({
${translated}
});
constSet(Config, "RELAXED", RELAXED);
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(OUT, translate(await readFile(SRC, "utf8")));
}
