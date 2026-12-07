import path from "path-browserify";
import ts from "typescript-5";
import packageUrls from "virtual:trails-package-urls";

export const PACKAGES: Readonly<Record<string, string>> = packageUrls;

export function packageShim(name: string): string | null {
  const url = PACKAGES[name];
  return url === undefined ? null : `export * from ${JSON.stringify(url)};`;
}

export function transpile(
  source: string,
  fileName: string,
  pkgBase: string,
  generationOf: ((path: string) => number | undefined) | null = null,
  resolveFile: (path: string) => string | null = () => null,
): string {
  const { outputText } = ts.transpileModule(source, {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      useDefineForClassFields: true,
      inlineSourceMap: true,
      inlineSources: true,
    },
  });
  const { importedFiles } = ts.preProcessFile(outputText, true, true);
  let out = outputText;
  for (const { fileName: spec, pos } of importedFiles.toSorted((a, b) => b.pos - a.pos)) {
    const start = pos + 1;
    if (spec.startsWith(".") || spec.startsWith("/")) {
      const [bare, query = ""] = spec.split("?", 2);
      const raw = path.resolve(path.dirname(fileName), bare);
      const file = resolveFile(raw);
      const target = file === null ? bare : `${bare.replace(/\/$/, "")}${file.slice(raw.length)}`;
      const generation = generationOf?.(file ?? raw);
      const params = new URLSearchParams(query);
      if (generation !== undefined) params.set("zeitwerk", String(generation));
      if (target === bare && generation === undefined) continue;
      const search = params.size ? `?${params}` : "";
      out = `${out.slice(0, start)}${target}${search}${out.slice(start + spec.length)}`;
      continue;
    }
    out = `${out.slice(0, start)}${pkgBase}${encodeURIComponent(spec)}${out.slice(start + spec.length)}`;
  }
  return out;
}

export type Problem = { path: string; line: number; column: number; message: string };

export function syntaxErrors(source: string, fileName: string): Problem[] {
  const { diagnostics = [] } = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return diagnostics.slice(0, 1).map((d) => {
    const at = d.file?.getLineAndCharacterOfPosition(d.start ?? 0);
    return {
      path: fileName,
      line: (at?.line ?? 0) + 1,
      column: (at?.character ?? 0) + 1,
      message: ts.flattenDiagnosticMessageText(d.messageText, " "),
    };
  });
}

function asyncCall(body: string): { js: string; ok: boolean } {
  const { outputText, diagnostics = [] } = ts.transpileModule(`(async () => ${body})()`, {
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  });
  return { js: outputText.trim().replace(/;$/, ""), ok: diagnostics.length === 0 };
}

function boundNames(name: ts.BindingName, into: string[]): void {
  if (ts.isIdentifier(name)) into.push(name.text);
  else
    for (const element of name.elements)
      if (!ts.isOmittedExpression(element)) boundNames(element.name, into);
}

export function consoleLine(code: string): string {
  const expression = asyncCall(`(\n${code}\n)`);
  if (expression.ok) return expression.js;
  const file = ts.createSourceFile("console.ts", code, ts.ScriptTarget.ES2022, true);
  const names: string[] = [];
  const edits: Array<{ start: number; end: number; text: string }> = [];
  const statements = file.statements;
  for (const statement of statements) {
    if (ts.isVariableStatement(statement)) {
      const list = statement.declarationList;
      for (const declaration of list.declarations) boundNames(declaration.name, names);
      const start = list.getStart(file);
      const keyword =
        list.flags & ts.NodeFlags.Const ? "const" : list.flags & ts.NodeFlags.Let ? "let" : "var";
      edits.push({ start, end: start + keyword.length, text: "var" });
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      names.push(statement.name.text);
    } else if (ts.isClassDeclaration(statement) && statement.name) {
      names.push(statement.name.text);
      const start = statement.getStart(file);
      edits.push({ start, end: start, text: `var ${statement.name.text} = ` });
      edits.push({ start: statement.end, end: statement.end, text: ";" });
    }
  }
  const last = statements.at(-1);
  if (last && ts.isExpressionStatement(last)) {
    edits.push({
      start: last.getStart(file),
      end: last.end,
      text: `return (${last.expression.getText(file)});`,
    });
  }
  let body = code;
  for (const edit of edits.toSorted((a, b) => b.start - a.start)) {
    body = `${body.slice(0, edit.start)}${edit.text}${body.slice(edit.end)}`;
  }
  const keep = names.length
    ? ` finally { __keep({ ${[...new Set(names)].join(", ")} }); }`
    : " finally {}";
  return asyncCall(`{\ntry {\n${body}\n}${keep}\n}`).js;
}
