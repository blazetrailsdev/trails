import path from "path-browserify";
import ts from "typescript-5";

export function packageShim(
  packages: Readonly<Record<string, string>>,
  name: string,
): string | null {
  return Object.hasOwn(packages, name) ? `export * from ${JSON.stringify(packages[name])};` : null;
}

export function importSpecifiers(source: string): { spec: string; start: number; end: number }[] {
  const file = ts.createSourceFile("module.js", source, ts.ScriptTarget.ESNext);
  const found: { spec: string; start: number; end: number }[] = [];
  const visit = (node: ts.Node): void => {
    const specifier =
      ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
        ? node.moduleSpecifier
        : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
          ? node.arguments[0]
          : undefined;
    if (specifier && ts.isStringLiteralLike(specifier))
      found.push({
        spec: specifier.text,
        start: specifier.getStart(file) + 1,
        end: specifier.end - 1,
      });
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found.sort((a, b) => b.start - a.start);
}

export function transpile(
  source: string,
  fileName: string,
  pkgBase: string,
  generationOf: ((path: string) => number | undefined) | null = null,
  resolveFile: (path: string) => string | null = () => null,
  reloadedPackage: (name: string) => string | null = () => null,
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
  let out = outputText;
  for (const { spec, start, end } of importSpecifiers(outputText)) {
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
      out = `${out.slice(0, start)}${target}${search}${out.slice(end)}`;
      continue;
    }
    const target = reloadedPackage(spec) ?? `${pkgBase}${encodeURIComponent(spec)}`;
    out = `${out.slice(0, start)}${target}${out.slice(end)}`;
  }
  return out;
}

export type Problem = { path: string; line: number; column: number; message: string };

export function syntaxErrors(source: string, fileName: string): Problem[] {
  const { diagnostics = [] } = ts.transpileModule(source, {
    fileName: fileName.replace(/\.d(?=(?:\.[^./]+)?\.ts$)/, ""),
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
  const file = ts.createSourceFile("console.ts", code, ts.ScriptTarget.ES2022, true);
  const statements = file.statements;
  const declares = statements.some(
    (s) => ts.isVariableStatement(s) || ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s),
  );
  const expression = declares ? null : asyncCall(`(\n${code}\n)`);
  let body: string;
  const names: string[] = [];
  const lexical: string[] = [];
  if (expression?.ok) {
    body = `return (\n${code}\n);`;
  } else {
    const edits: Array<{ start: number; end: number; text: string }> = [];
    const hoisted: string[] = [];
    for (const statement of statements) {
      const at = { start: statement.getStart(file), end: statement.end };
      if (ts.isVariableStatement(statement)) {
        const flags = statement.declarationList.flags;
        const bound: string[] = [];
        const assignments = statement.declarationList.declarations.map((declaration) => {
          boundNames(declaration.name, bound);
          const value = declaration.initializer?.getText(file) ?? "undefined";
          return `(${declaration.name.getText(file)} = ${value})`;
        });
        names.push(...bound);
        const bind =
          flags & (ts.NodeFlags.Const | ts.NodeFlags.Let)
            ? `__bind(${JSON.stringify(bound)}, ${Boolean(flags & ts.NodeFlags.Const)});`
            : "";
        if (bind) lexical.push(...bound);
        edits.push({ ...at, text: `;${assignments.join(", ")};${bind}` });
      } else if (ts.isFunctionDeclaration(statement) && statement.name) {
        names.push(statement.name.text);
        hoisted.push(`;${statement.name.text} = (${statement.getText(file)});`);
        edits.push({ ...at, text: ";" });
      } else if (ts.isClassDeclaration(statement) && statement.name) {
        names.push(statement.name.text);
        edits.push({ ...at, text: `;${statement.name.text} = (${statement.getText(file)});` });
      }
    }
    const last = statements.at(-1);
    if (last && ts.isExpressionStatement(last)) {
      edits.push({
        start: last.getStart(file),
        end: last.end,
        text: `;return (${last.expression.getText(file)});`,
      });
    }
    body = code;
    for (const edit of edits.toSorted((a, b) => b.start - a.start)) {
      body = `${body.slice(0, edit.start)}${edit.text}${body.slice(edit.end)}`;
    }
    body = `${hoisted.join("\n")}\n${body}`;
  }
  const declared = JSON.stringify([...new Set(names)]);
  return asyncCall(`{
const __lexical = (__scope[Symbol.for("trails:console-lexical")] ??= new Set());
for (const name of ${JSON.stringify([...new Set(names)])})
if (__lexical.has(name)) throw new SyntaxError(\`Identifier '\${name}' has already been declared\`);
const __bind = (bound, constant) => {
for (const name of bound) {
__lexical.add(name);
if (!constant) continue;
const value = __scope[name];
Object.defineProperty(__scope, name, {
get: () => value,
set() { throw new TypeError("Assignment to constant variable."); },
enumerable: true,
configurable: true,
});
}
};
const __declared = ${declared}.filter((name) => !(name in __scope));
for (const name of __declared) __scope[name] = undefined;
try {
with (__scope) {
${body}
}
} catch (error) {
for (const name of __declared) if (__scope[name] === undefined) { delete __scope[name]; __lexical.delete(name); }
throw error;
}
}`).js;
}
