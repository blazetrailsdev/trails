import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import ts from "typescript-5";

export interface CoverageRow {
  file: string;
  name: string;
  status: "covered" | "uncovered" | "excluded";
}

async function tsFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true });
  return entries.filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts")).sort();
}

async function parse(dir: string, rel: string) {
  const text = await readFile(join(dir, rel), "utf8");
  return { text, source: ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true) };
}

export async function citedExports(lib: string): Promise<{ file: string; name: string }[]> {
  const out: { file: string; name: string }[] = [];
  for (const rel of await tsFiles(lib)) {
    const { text, source } = await parse(lib, rel);
    for (const stmt of source.statements) {
      const modifiers = ts.canHaveModifiers(stmt) ? (ts.getModifiers(stmt) ?? []) : [];
      if (!modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
      const isDefault = modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
      let names: string[] = [];
      if (ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt)) {
        names = [stmt.name?.text ?? (isDefault ? "default" : "")];
      } else if (ts.isVariableStatement(stmt)) {
        names = stmt.declarationList.declarations.map((d) => d.name.getText(source));
      }
      const cited = (ts.getLeadingCommentRanges(text, stmt.pos) ?? []).some(
        (c) => text.startsWith("/**", c.pos) && text.slice(c.pos, c.end).includes("vendor/ruby/"),
      );
      if (cited) for (const name of names.filter(Boolean)) out.push({ file: `lib/${rel}`, name });
    }
  }
  return out;
}

export async function specCalls(specs: string): Promise<Set<string>> {
  const called = new Set<string>();
  for (const rel of await tsFiles(specs)) {
    const { source } = await parse(specs, rel);
    const imported = new Map<string, string>();
    let tsBody: ts.Node | undefined;
    const visit = (node: ts.Node): void => {
      if (
        ts.isImportDeclaration(node) &&
        !node.importClause?.isTypeOnly &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        node.moduleSpecifier.text.startsWith("../../lib/")
      ) {
        const file = `lib/${node.moduleSpecifier.text.slice(10).replace(/\.js$/, ".ts")}`;
        const bindings = node.importClause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) {
          for (const el of bindings.elements) {
            if (el.isTypeOnly) continue;
            imported.set(el.name.text, `${file}#${(el.propertyName ?? el.name).text}`);
          }
        }
      }
      if (ts.isPropertyAssignment(node) && node.name.getText(source) === "ts") tsBody = node;
      ts.forEachChild(node, visit);
    };
    visit(source);
    const locals = new Map<string, ts.Node>();
    for (const stmt of source.statements) {
      if (ts.isFunctionDeclaration(stmt) && stmt.name) locals.set(stmt.name.text, stmt);
      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (ts.isIdentifier(decl.name)) locals.set(decl.name.text, decl);
        }
      }
    }
    const seen = new Set<ts.Node>();
    const collect = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && imported.has(node.text)) called.add(imported.get(node.text)!);
      const local = ts.isIdentifier(node) ? locals.get(node.text) : undefined;
      if (local && !seen.has(local)) {
        seen.add(local);
        collect(local);
      }
      ts.forEachChild(node, collect);
    };
    if (tsBody) collect(tsBody);
  }
  return called;
}

export async function coverage(root: string) {
  const exclude = JSON.parse(
    await readFile(join(root, "fuzz", "coverage-exclude.json"), "utf8"),
  ) as Record<string, string>;
  const cited = await citedExports(join(root, "lib"));
  const called = await specCalls(join(root, "fuzz", "specs"));
  const rows: CoverageRow[] = cited.map(({ file, name }) => {
    const key = `${file}#${name}`;
    const status = called.has(key) ? "covered" : key in exclude ? "excluded" : "uncovered";
    return { file, name, status };
  });
  const keys = new Set(cited.map(({ file, name }) => `${file}#${name}`));
  const stale = Object.keys(exclude).filter((k) => !keys.has(k) || called.has(k));
  return { rows, stale };
}
