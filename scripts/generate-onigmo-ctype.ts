/**
 * Regenerates packages/ruby-compat/lib/onigmo-ctype.ts: the Unicode ctype code
 * ranges Onigmo compiles into MRI (`CR_Print`, `CR_Alpha`, `CR_Digit` in
 * `vendor/ruby/v3.3.11/enc/unicode/15.0.0/name2ctype.h`), and the code points its
 * case tables carry (`casefold.h`), which bound the case mapping to Unicode 15.0.
 *
 * `String#inspect`'s printable test, `String#succ`'s alnum classes and
 * `String#grapheme_clusters`' `\X` (the `Grapheme_Cluster_Break_*` and
 * `Extended_Pictographic` ranges) read these
 * tables, so they answer for Ruby's Unicode version (15.0.0 on 3.3), not for
 * whichever newer Unicode the JS engine's `\p{…}` classes carry: a character
 * assigned after 15.0 is unprintable to MRI and is escaped.
 *
 * `generate-onigmo-ctype.test.ts` runs this script and asserts it still
 * produces the committed module, skipping where `vendor/ruby` is absent.
 *
 * Run with `pnpm tsx scripts/generate-onigmo-ctype.ts > packages/ruby-compat/lib/onigmo-ctype.ts`.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const NAME2CTYPE = "vendor/ruby/v3.3.11/enc/unicode/15.0.0/name2ctype.h";
export const CASEFOLD = "vendor/ruby/v3.3.11/enc/unicode/15.0.0/casefold.h";
const TABLES = [
  "Print",
  "Alpha",
  "Digit",
  "Regional_Indicator",
  "Extended_Pictographic",
  "Grapheme_Cluster_Break_Prepend",
  "Grapheme_Cluster_Break_Control",
  "Grapheme_Cluster_Break_Extend",
  "Grapheme_Cluster_Break_SpacingMark",
  "Grapheme_Cluster_Break_L",
  "Grapheme_Cluster_Break_V",
  "Grapheme_Cluster_Break_T",
  "Grapheme_Cluster_Break_LV",
  "Grapheme_Cluster_Break_LVT",
] as const;

function extract(header: string, name: string): number[] {
  const start = header.indexOf(`static const OnigCodePoint CR_${name}[] = {`);
  if (start < 0) throw new Error(`CR_${name} not found in ${NAME2CTYPE}`);
  const end = header.indexOf(`}; /* CR_${name} */`, start);
  const body = header.slice(header.indexOf("{", start) + 1, end);
  const [count, ...ranges] = (body.match(/0x[0-9a-f]+|\d+/gi) ?? []).map((n) => Number(n));
  if (ranges.length !== count * 2)
    throw new Error(`CR_${name}: ${count} ranges, ${ranges.length / 2} read`);
  return ranges;
}

/** The code points `CaseFold_11_Table` and `CaseUnfold_11_Table` key, as [first, last] pairs. */
function caseMapped(casefold: string): number[] {
  const codes = new Set<number>();
  for (const table of ["CaseFold_11_Table", "CaseUnfold_11_Table"]) {
    const start = casefold.indexOf(`${table}[] = {`);
    if (start < 0) throw new Error(`${table} not found in ${CASEFOLD}`);
    const body = casefold.slice(start, casefold.indexOf("};", start));
    for (const m of body.matchAll(/^\s*\{(0x[0-9a-f]+),/gim)) codes.add(Number(m[1]));
  }
  const sorted = [...codes].sort((a, b) => a - b);
  const ranges: number[] = [];
  for (const c of sorted) {
    if (ranges.length > 0 && ranges.at(-1) === c - 1) ranges[ranges.length - 1] = c;
    else ranges.push(c, c);
  }
  return ranges;
}

interface FoldEntry {
  code: number;
  flags: string[];
  index: number | null;
  to: number[];
}

function foldEntries(casefold: string, table: string): FoldEntry[] {
  const start = casefold.indexOf(`${table}[] = {`);
  const body = casefold.slice(start, casefold.indexOf("};", start));
  return [...body.matchAll(/^\s*\{(0x[0-9a-f]+), \{([^,]+), \{([^}]*)\}\}\},/gim)].map((m) => {
    const flags = m[2].split("|").map((f) => f.trim());
    const idx = flags.find((f) => f.startsWith("I("));
    return {
      code: Number(m[1]),
      flags,
      index: idx ? Number(idx.slice(2, -1)) : null,
      to: m[3].split(",").map((n) => Number(n.trim())),
    };
  });
}

function specials(casefold: string): { len: number | null; cp: number }[] {
  const start = casefold.indexOf("CaseMappingSpecials[] = {");
  const body = casefold.slice(casefold.indexOf("{", start) + 1, casefold.indexOf("};", start));
  return [...body.matchAll(/(?:L\((\d)\)\|)?(0x[0-9a-f]+)/gi)].map((m) => ({
    len: m[1] ? Number(m[1]) : null,
    cp: Number(m[2]),
  }));
}

/**
 * The titlecase and swapcase of each code point `onigenc_unicode_case_map`
 * (`vendor/ruby/v3.3.11/enc/unicode.c:684-790`) maps through `ONIGENC_CASE_IS_TITLECASE`,
 * `ONIGENC_CASE_TITLECASE` or `CaseMappingSpecials`, rather than through its
 * plain fold or unfold target.
 */
function caseSpecials(casefold: string): {
  title: Map<number, number[]>;
  swap: Map<number, number[]>;
} {
  const sp = specials(casefold);
  const segment = (i: number) => sp.slice(i, i + sp[i].len!).map((t) => t.cp);
  const title = new Map<number, number[]>();
  const swap = new Map<number, number[]>();
  for (const e of foldEntries(casefold, "CaseFold_11_Table")) {
    if (e.flags.includes("IT")) {
      title.set(e.code, [e.code]);
      swap.set(e.code, segment(e.index!));
    } else if (e.flags.includes("ST")) title.set(e.code, segment(e.index!));
  }
  for (const e of foldEntries(casefold, "CaseUnfold_11_Table")) {
    if (e.flags.includes("IT")) title.set(e.code, [e.code]);
    else if (e.flags.includes("ST")) title.set(e.code, [e.to[1]]);
  }
  return { title, swap };
}

function emitMap(lines: string[], name: string, doc: string, map: Map<number, number[]>): void {
  lines.push(
    "/**",
    ...doc.split("\n").map((l) => ` * ${l}`),
    " *",
    " * @noRailsEquivalent PERMANENT",
    " */",
  );
  lines.push(`export const ${name}: ReadonlyMap<number, readonly number[]> = new Map([`);
  for (const [k, v] of [...map].sort((a, b) => a[0] - b[0]))
    lines.push(`  [${k}, [${v.join(", ")}]],`);
  lines.push("]);", "");
}

export async function generate(): Promise<string> {
  const header = await readFile(path.join(REPO_ROOT, NAME2CTYPE), "utf8");
  const casefold = await readFile(path.join(REPO_ROOT, CASEFOLD), "utf8");
  const lines: string[] = [];
  const lineOf = (text: string, needle: string) =>
    text.slice(0, text.indexOf(needle)).split("\n").length;
  for (const name of TABLES) {
    const ranges = extract(header, name);
    lines.push(
      "/**",
      ` * \`CR_${name}\` (\`${NAME2CTYPE}:${lineOf(header, `CR_${name}[] = {`)}\`), as [first, last]`,
      " * pairs. Generated by `scripts/generate-onigmo-ctype.ts`.",
      " *",
      " * @noRailsEquivalent PERMANENT",
      " */",
      `export const CR_${name.toUpperCase()}: readonly number[] = [`,
    );
    for (let i = 0; i < ranges.length; i += 16) {
      lines.push(`  ${ranges.slice(i, i + 16).join(", ")},`);
    }
    lines.push("];", "");
  }
  const mapped = caseMapped(casefold);
  lines.push(
    "/**",
    ` * The code points \`onigenc_unicode_fold_lookup\` or \`onigenc_unicode_unfold1_lookup\``,
    ` * finds (\`CaseFold_11_Table\`, \`${CASEFOLD}:${lineOf(casefold, "CaseFold_11_Table[] = {")}\`, and`,
    ` * \`CaseUnfold_11_Table\`, \`${CASEFOLD}:${lineOf(casefold, "CaseUnfold_11_Table[] = {")}\`), as [first, last] pairs.`,
    " * `onigenc_unicode_case_map` leaves any other code point unchanged. Generated by",
    " * `scripts/generate-onigmo-ctype.ts`.",
    " *",
    " * @noRailsEquivalent PERMANENT",
    " */",
    "export const CASE_MAPPED: readonly number[] = [",
  );
  for (let i = 0; i < mapped.length; i += 16)
    lines.push(`  ${mapped.slice(i, i + 16).join(", ")},`);
  lines.push("];", "");
  const { title, swap } = caseSpecials(casefold);
  const at = (needle: string) => `\`${CASEFOLD}:${lineOf(casefold, needle)}\``;
  emitMap(
    lines,
    "TITLECASE_SPECIALS",
    `The titlecase of each code point \`onigenc_unicode_case_map\` titlecases other than by\nupcasing (\`vendor/ruby/v3.3.11/enc/unicode.c:727-731\`, \`:744-748\`, \`:782-787\`):\nitself where \`IT\` is set, else its \`CaseMappingSpecials\` entry (${at("CaseMappingSpecials[] = {")})\nor its unfold target. Generated by \`scripts/generate-onigmo-ctype.ts\`.`,
    title,
  );
  emitMap(
    lines,
    "SWAPCASE_SPECIALS",
    `The swapcase of each \`IT\` code point, its first \`CaseMappingSpecials\` entry\n(\`vendor/ruby/v3.3.11/enc/unicode.c:740-744\`). Generated by \`scripts/generate-onigmo-ctype.ts\`.`,
    swap,
  );
  lines.push(
    "/**",
    " * `onig_is_in_code_range` (`vendor/ruby/v3.3.11/regcomp.c:6120`): a binary search",
    " * of a ctype's [first, last] pairs.",
    " *",
    " * @noRailsEquivalent PERMANENT",
    " */",
    "export function onigIsInCodeRange(data: readonly number[], code: number): boolean {",
    "  const n = data.length / 2;",
    "  let low = 0;",
    "  let high = n;",
    "  while (low < high) {",
    "    const x = (low + high) >> 1;",
    "    if (code > data[x * 2 + 1]) low = x + 1;",
    "    else high = x;",
    "  }",
    "  return low < n && code >= data[low * 2];",
    "}",
    "",
  );
  return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  generate().then(
    (out) => process.stdout.write(out),
    (e: unknown) => {
      console.error(e);
      process.exitCode = 1;
    },
  );
}
