import ts from "typescript-5";
import type { LineDelta, TscPlugin } from "./plugin.js";
import { remapDiagnostics, type RemapHost } from "./remap.js";

export interface VirtualizedProgramOptions {
  rootNames: readonly string[];
  options: ts.CompilerOptions;
  plugins: readonly TscPlugin[];
  host?: ts.CompilerHost;
  oldProgram?: ts.Program;
}

type Virtualized = Map<
  string,
  { source: string; text: string | null; deltas: readonly LineDelta[] | undefined }
>;

const caches = new WeakMap<ts.CompilerHost, WeakMap<readonly TscPlugin[], Virtualized>>();
const remapHosts = new WeakMap<ts.Program, RemapHost>();

/** @noRailsEquivalent PERMANENT */
export function createVirtualizedProgram(opts: VirtualizedProgramOptions): ts.Program {
  const base = opts.host ?? ts.createCompilerHost(opts.options, true);
  if (opts.plugins.length === 0) {
    return ts.createProgram({ ...opts, host: base });
  }
  let byPlugins = caches.get(base);
  if (byPlugins === undefined) caches.set(base, (byPlugins = new WeakMap()));
  let virtualized = byPlugins.get(opts.plugins);
  if (virtualized === undefined) byPlugins.set(opts.plugins, (virtualized = new Map()));
  const cache = virtualized;
  const virtualText = (fileName: string): string | null => {
    if (fileName.endsWith(".d.ts")) return null;
    const plugins = opts.plugins.filter((p) => p.extensions.some((e) => fileName.endsWith(e)));
    if (plugins.length === 0) return null;
    const source = base.readFile(fileName);
    if (source === undefined) return null;
    const hit = cache.get(fileName);
    if (hit?.source === source) return hit.text;
    let text: string | null = null;
    let deltas: readonly LineDelta[] | undefined;
    for (const plugin of plugins) {
      const output = plugin.virtualize(fileName, source);
      text = output?.ts ?? null;
      deltas = output?.deltas;
      if (text !== null) break;
    }
    cache.set(fileName, { source, text, deltas });
    return text;
  };
  const host: ts.CompilerHost = Object.create(base) as ts.CompilerHost;
  host.getSourceFile = (fileName, languageVersion, ...rest) => {
    const text = virtualText(fileName);
    return text === null
      ? base.getSourceFile(fileName, languageVersion, ...rest)
      : ts.createSourceFile(fileName, text, languageVersion, true);
  };
  host.readFile = (fileName) => virtualText(fileName) ?? base.readFile(fileName);
  const program = ts.createProgram({
    rootNames: opts.rootNames,
    options: opts.options,
    host,
    oldProgram: opts.oldProgram,
  });
  const entry = (fileName: string) => {
    const hit = cache.get(fileName) ?? cache.get(ts.sys.resolvePath(fileName));
    return hit?.text == null ? undefined : hit;
  };
  remapHosts.set(program, {
    getDeltasForFile: (fileName) => entry(fileName)?.deltas,
    getOriginalText: (fileName) => entry(fileName)?.source,
  });
  return program;
}

/** @noRailsEquivalent PERMANENT */
export function remapProgramDiagnostics(
  program: ts.Program,
  diagnostics: readonly ts.Diagnostic[],
): ts.Diagnostic[] {
  const host = remapHosts.get(program);
  return host === undefined ? [...diagnostics] : remapDiagnostics(diagnostics, host);
}
