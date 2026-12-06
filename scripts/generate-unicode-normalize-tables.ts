/**
 * Regenerates packages/ruby-compat/lib/unicode-normalize/tables.ts from MRI's
 * `vendor/ruby/v3.3.11/lib/unicode_normalize/tables.rb` (Unicode 15.0.0), which
 * `UnicodeNormalize` (`lib/unicode-normalize/normalize.ts`) reads in place of the
 * JS engine's newer ICU tables. Needs `ruby` on PATH: the tables are Ruby source,
 * so Ruby loads them and `JSON.generate` dumps each constant.
 *
 * Run with `pnpm tsx scripts/generate-unicode-normalize-tables.ts > packages/ruby-compat/lib/unicode-normalize/tables.ts`.
 */
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TABLES_RB = "vendor/ruby/v3.3.11/lib/unicode_normalize/tables.rb";

const CONSTANTS: [string, string][] = [
  ["REGEXP_D_STRING", "string"],
  ["REGEXP_C_STRING", "string"],
  ["REGEXP_K_STRING", "string"],
  ["CLASS_TABLE", "Record<string, number>"],
  ["DECOMPOSITION_TABLE", "Record<string, string>"],
  ["KOMPATIBLE_TABLE", "Record<string, string>"],
  ["COMPOSITION_TABLE", "Record<string, string>"],
];

const RUBY = `
require "json"
require File.expand_path(ARGV.shift)
ARGV.each { |n| puts JSON.generate(JSON.generate(UnicodeNormalize.const_get(n), ascii_only: true), ascii_only: true) }
`;

const { stdout } = await promisify(execFile)(
  "ruby",
  ["-e", RUBY, path.join(REPO_ROOT, TABLES_RB), ...CONSTANTS.map(([name]) => name)],
  { maxBuffer: 1 << 26 },
);
const lines = stdout.trimEnd().split("\n");
const source = (await readFile(path.join(REPO_ROOT, TABLES_RB), "utf8")).split("\n");
const out = CONSTANTS.map(([name, type], i) => {
  const line = source.findIndex((l) => l.trimStart().startsWith(`${name} =`)) + 1;
  return `/**\n * \`UnicodeNormalize::${name}\` (\`${TABLES_RB}:${line}\`).\n *\n * @noRailsEquivalent PERMANENT\n */\nexport const ${name}: ${type} = JSON.parse(${lines[i]});\n`;
});
console.log(out.join("\n").trimEnd());
