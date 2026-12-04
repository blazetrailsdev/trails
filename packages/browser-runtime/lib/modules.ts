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

export function consoleLine(code: string): string {
  const expression = asyncCall(`(\n${code}\n)`);
  return expression.ok ? expression.js : asyncCall(`{\n${code}\n}`).js;
}
