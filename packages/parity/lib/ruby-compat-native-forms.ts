/**
 * `pnpm parity:ruby-compat:native-forms`: writes
 * `eslint/ruby-compat-native-required.json` (rows tagged `enforced`) and
 * `eslint/ruby-compat-native-candidates.json` (the other rows) from the
 * `@nativeForm` tags on ruby-compat's exports, the shape
 * `packages/ruby-compat/README.md` documents. `--check` reds where the files
 * on disk differ from the tags.
 */
import ts from "typescript-6";
import { ROOT_DIR } from "./root.js";
import type { NativeRow } from "../../../eslint/ruby-compat-native-required.mjs";

export const description =
  "write eslint/ruby-compat-native-required.json from the @nativeForm tags";

const ROOT = `${ROOT_DIR}/`;
const REQUIRED = `${ROOT}eslint/ruby-compat-native-required.json`;
const CANDIDATES = `${ROOT}eslint/ruby-compat-native-candidates.json`;
const LIB = `${ROOT}packages/ruby-compat/lib/`;

/** A form-tagged declaration the ruby-compat entry does not export: it writes no row. */
export const ORPHANED = Symbol("orphaned");

export interface NativeForm {
  row: NativeRow | null;
  enforced: boolean;
}

/**
 * One `@nativeForm` tag's text: `none`, or a backquoted form followed by
 * `key=value` pairs (`member`, `maxArgs`, `kinds`, `elements`,
 * `symbolAliases`) and the bare flags `void`, `argumentsDispatch` and `enforced`.
 */
export function parseNativeForm(name: string, text: string): NativeForm {
  const trimmed = text.trim();
  if (trimmed === "none") return { row: null, enforced: false };
  const match = /^`(.+)`((?:\s+\w+(?:=\S+)?)*)$/su.exec(trimmed);
  if (match === null) throw new Error(`${name}: @nativeForm needs \`none\` or a \`form\``);
  const row: NativeRow = { member: name, native: match[1], maxArgs: 1 };
  let enforced = false;
  for (const word of match[2].trim().split(/\s+/u).filter(Boolean)) {
    const [key, value] = word.split("=", 2);
    if (value === undefined && key === "enforced") enforced = true;
    else if (value === undefined && key === "void") row.void = true;
    else if (value === undefined && key === "argumentsDispatch") row.argumentsDispatch = true;
    else if (key === "member") row.member = value;
    else if (key === "maxArgs") row.maxArgs = Number(value);
    else if (key === "kinds" || key === "elements" || key === "symbolAliases") {
      row[key] = value.split(",");
    } else throw new Error(`${name}: unknown @nativeForm argument ${word}`);
  }
  return { row, enforced };
}

function tagText(decl: ts.Declaration): string | undefined {
  const tag = ts.getJSDocTags(decl).find((t) => t.tagName.text === "nativeForm");
  if (tag === undefined) return undefined;
  return typeof tag.comment === "string" ? tag.comment : ts.getTextOfJSDocComment(tag.comment);
}

/**
 * Every function export of the ruby-compat entry, by name, with its
 * `@nativeForm` tag, or the `lib/`-relative file of its declaration where it
 * has none.
 */
export function exportedForms(lib = LIB): Map<string, NativeForm | string | typeof ORPHANED> {
  const INDEX = `${lib}index.ts`;
  const program = ts.createProgram(
    [INDEX, ...ts.sys.readDirectory(lib, [".ts"]).filter((f) => !f.endsWith(".test.ts"))],
    { allowJs: false, noEmit: true },
  );
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(INDEX)!;
  const forms = new Map<string, NativeForm | string | typeof ORPHANED>();
  const reached = new Set<ts.Declaration>();
  for (const sym of checker.getExportsOfModule(checker.getSymbolAtLocation(sf)!)) {
    const target = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
    const decls = (target.declarations ?? []).filter(
      (d) => ts.isFunctionDeclaration(d) || ts.isVariableDeclaration(d),
    );
    if (decls.length === 0) continue;
    if (checker.getTypeOfSymbol(target).getCallSignatures().length === 0) continue;
    for (const d of decls) reached.add(d);
    const text = decls.map(tagText).find((t) => t !== undefined);
    forms.set(
      sym.name,
      text === undefined
        ? decls[0].getSourceFile().fileName.slice(lib.length)
        : parseNativeForm(sym.name, text),
    );
  }
  for (const file of program.getSourceFiles()) {
    if (!file.fileName.startsWith(lib)) continue;
    const visit = (node: ts.Node): void => {
      if (TAGGABLE.some((is) => is(node))) {
        const d = node as ts.NamedDeclaration;
        const text = tagText(d);
        if (text !== undefined && text.trim() !== "none" && !reached.has(d)) {
          forms.set(`${d.name?.getText() ?? "?"} (${file.fileName.slice(lib.length)})`, ORPHANED);
        }
      }
      ts.forEachChild(node, visit);
    };
    ts.forEachChild(file, visit);
  }
  return forms;
}

const TAGGABLE: ((node: ts.Node) => boolean)[] = [
  ts.isFunctionDeclaration,
  ts.isVariableDeclaration,
  ts.isMethodDeclaration,
  ts.isPropertyDeclaration,
  ts.isGetAccessorDeclaration,
  ts.isSetAccessorDeclaration,
  ts.isPropertyAssignment,
  ts.isShorthandPropertyAssignment,
  ts.isMethodSignature,
  ts.isPropertySignature,
];

function render(rows: [string, NativeRow][]): string {
  const sorted = rows.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `${JSON.stringify(Object.fromEntries(sorted), null, 2)}\n`;
}

/**
 * The two files' contents as the tags write them, and the untagged exports.
 */
export function nativeFormFiles(lib = LIB): {
  required: string;
  candidates: string;
  untagged: string[];
  orphaned: string[];
} {
  const required: [string, NativeRow][] = [];
  const candidates: [string, NativeRow][] = [];
  const untagged: string[] = [];
  const orphaned: string[] = [];
  for (const [name, form] of exportedForms(lib)) {
    if (form === ORPHANED) orphaned.push(name);
    else if (typeof form === "string") {
      untagged.push(`${name} (${form})`);
    } else if (form.row) (form.enforced ? required : candidates).push([name, form.row]);
  }
  return { required: render(required), candidates: render(candidates), untagged, orphaned };
}

/** @noRailsEquivalent PERMANENT */
export async function main(argv: readonly string[] = []): Promise<string> {
  const prettier = await import("prettier");
  const files = nativeFormFiles();
  const stale: string[] = [];
  for (const [file, raw] of [
    [REQUIRED, files.required],
    [CANDIDATES, files.candidates],
  ] as const) {
    const next = await prettier.format(raw, {
      ...(await prettier.resolveConfig(file)),
      filepath: file,
    });
    if (ts.sys.readFile(file) === next) continue;
    if (argv.includes("--check")) stale.push(file.slice(ROOT.length));
    else ts.sys.writeFile(file, next);
  }
  if (files.orphaned.length > 0) {
    throw new Error(
      `@nativeForm on a declaration the entry does not export:\n  ${files.orphaned.join("\n  ")}`,
    );
  }
  if (files.untagged.length > 0) {
    throw new Error(`Exported with no @nativeForm tag:\n  ${files.untagged.join("\n  ")}`);
  }
  if (stale.length > 0) {
    throw new Error(
      `Stale — run \`pnpm parity:ruby-compat:native-forms\`:\n  ${stale.join("\n  ")}`,
    );
  }
  return "native-form tables match the @nativeForm tags.";
}
