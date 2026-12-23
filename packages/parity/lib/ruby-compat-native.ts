/**
 * `pnpm parity:ruby-compat:native`: for every row of
 * `eslint/ruby-compat-native-required.json` (enforced) and
 * `eslint/ruby-compat-native-candidates.json` (report-only), the call sites
 * outside ruby-compat where the helper is called on a native receiver, per
 * package. One TypeScript program over the whole population, with the rule's
 * own receiver test, so a candidate is measured before anyone sweeps it and a
 * candidate at zero sites can be promoted with no sweep. `--json <path>` writes
 * the counts for the stats DB; `--package <name>` scopes the population.
 */
import ts from "typescript-6";
import { ROOT_DIR } from "./root.js";
import {
  type NativeRow,
  isCountedCall,
  NATIVE_CANDIDATES,
  NATIVE_REQUIRED,
  receiverNodeIsNative,
  argumentNodesAreNative,
} from "../../../eslint/ruby-compat-native-required.mjs";

export const description =
  "report native-form helper calls listed in ruby-compat-native-required.json";

const ROOT = `${ROOT_DIR}/`;
const SOURCE = /^@blazetrails\/ruby-compat(\/|$)/;

type Counts = Record<string, Record<string, number>>;

function population(only: string | undefined): string[] {
  const dir = only === undefined ? `${ROOT}packages` : `${ROOT}packages/${only}`;
  return ts.sys
    .readDirectory(dir, [".ts", ".tsx"], ["**/node_modules", "**/dist", "**/*.d.ts"], ["**/*"])
    .filter((file) => !file.startsWith(`${ROOT}packages/ruby-compat/`))
    .filter((file) => (ts.sys.readFile(file) ?? "").includes("@blazetrails/ruby-compat"));
}

function packageOf(file: string): string {
  return file.slice(`${ROOT}packages/`.length).split("/")[0];
}

function bindings(sf: ts.SourceFile, rows: Record<string, NativeRow>): Map<string, string> {
  const bound = new Map<string, string>();
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    if (!SOURCE.test(stmt.moduleSpecifier.text)) continue;
    const named = stmt.importClause?.namedBindings;
    if (named === undefined || !ts.isNamedImports(named)) continue;
    for (const spec of named.elements) {
      const imported = (spec.propertyName ?? spec.name).text;
      if (Object.hasOwn(rows, imported)) bound.set(spec.name.text, imported);
    }
  }
  return bound;
}

function disabled(sf: ts.SourceFile, node: ts.Node): boolean {
  const RULE = "ruby-compat-native-required";
  const names = (rules: string) => rules.split(" -- ")[0].trim();
  const directive = (text: string | undefined, kind: string) => {
    const match = text?.match(new RegExp(`eslint-${kind}(?![-\\w])([^*\\n]*)`));
    return match === null || match === undefined ? null : names(match[1]);
  };
  const start = node.getStart(sf);
  const line = sf.getLineAndCharacterOfPosition(start).line;
  const lines = sf.text.split("\n");
  const same = directive(lines[line], "disable-line");
  if (same !== null && (same === "" || same.includes(RULE))) return true;
  const prev = line > 0 ? directive(lines[line - 1], "disable-next-line") : null;
  if (prev !== null && (prev === "" || prev.includes(RULE))) return true;
  let off = false;
  for (const match of sf.text
    .slice(0, start)
    .matchAll(/\/\*\s*eslint-(disable|enable)(?![-\w])([^*]*)\*\//g)) {
    const rules = names(match[2]);
    if (rules === "" || rules.includes(RULE)) off = match[1] === "disable";
  }
  return off;
}

/** @noRailsEquivalent PERMANENT */
export function count(files: readonly string[]): Counts {
  const rows: Record<string, NativeRow> = { ...NATIVE_CANDIDATES, ...NATIVE_REQUIRED };
  const { config } = ts.readConfigFile(`${ROOT}tsconfig.json`, ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, ROOT);
  const program = ts.createProgram(files, { ...options, noEmit: true, skipLibCheck: true });
  const counts: Counts = Object.fromEntries(Object.keys(rows).map((helper) => [helper, {}]));
  for (const file of files) {
    const sf = program.getSourceFile(file);
    if (sf === undefined) continue;
    const bound = bindings(sf, rows);
    if (bound.size === 0) continue;
    const visit = (node: ts.Node, parent: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const helper = bound.get(node.expression.text);
        const receiver = node.arguments[0];
        if (helper !== undefined && receiver !== undefined && !ts.isSpreadElement(receiver)) {
          const entry = rows[helper];
          if (
            isCountedCall(entry, node.arguments.length, ts.isExpressionStatement(parent)) &&
            receiverNodeIsNative(program, receiver, entry) &&
            argumentNodesAreNative(program, [...node.arguments], entry) &&
            !disabled(sf, node)
          ) {
            const pkg = packageOf(file);
            counts[helper][pkg] = (counts[helper][pkg] ?? 0) + 1;
          }
        }
      }
      ts.forEachChild(node, (child) => visit(child, node));
    };
    visit(sf, sf);
  }
  return counts;
}

function render(counts: Counts): string {
  const total = (helper: string) => Object.values(counts[helper]).reduce((a, b) => a + b, 0);
  const lines: string[] = [];
  for (const [label, rows] of [
    ["enforced", NATIVE_REQUIRED],
    ["candidates", NATIVE_CANDIDATES],
  ] as const) {
    lines.push(`${label}:`);
    for (const helper of Object.keys(rows).sort()) {
      const per = Object.entries(counts[helper])
        .sort(([, a], [, b]) => b - a)
        .map(([pkg, n]) => `${pkg} ${n}`)
        .join(", ");
      lines.push(`  ${helper.padEnd(20)} ${String(total(helper)).padStart(5)}  ${per}`);
    }
  }
  const zero = Object.keys(NATIVE_CANDIDATES).filter((helper) => total(helper) === 0);
  lines.push(
    "",
    zero.length === 0
      ? "No candidate is at zero sites."
      : `Zero sites, promotable with no sweep: ${zero.sort().join(", ")}`,
  );
  return lines.join("\n");
}

/** @noRailsEquivalent PERMANENT */
export function main(argv: readonly string[] = []): string {
  const flag = (name: string) => {
    const i = argv.indexOf(name);
    return i === -1 ? undefined : argv[i + 1];
  };
  const counts = count(population(flag("--package")));
  const json = flag("--json");
  if (json !== undefined) ts.sys.writeFile(json, `${JSON.stringify(counts, null, 2)}\n`);
  return render(counts);
}
