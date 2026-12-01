import ts from "typescript-5";
import type { TscPlugin } from "./plugin.js";

export interface VirtualizedProgramOptions {
  rootNames: readonly string[];
  options: ts.CompilerOptions;
  plugins: readonly TscPlugin[];
  host?: ts.CompilerHost;
  oldProgram?: ts.Program;
}

const virtualizedHosts = new WeakSet<ts.CompilerHost>();

/** @noRailsEquivalent PERMANENT */
export function createVirtualizedProgram(opts: VirtualizedProgramOptions): ts.Program {
  const host = opts.host ?? ts.createCompilerHost(opts.options, true);
  if (!virtualizedHosts.has(host) && opts.plugins.length > 0) {
    virtualizedHosts.add(host);
    const getSourceFile = host.getSourceFile.bind(host);
    const readFile = host.readFile.bind(host);
    const virtualized = new Map<string, string | null>();
    const virtualText = (fileName: string): string | null => {
      if (virtualized.has(fileName)) return virtualized.get(fileName)!;
      let out: string | null = null;
      const plugins = opts.plugins.filter((p) => p.extensions.some((e) => fileName.endsWith(e)));
      if (plugins.length > 0 && !fileName.endsWith(".d.ts")) {
        const source = readFile(fileName);
        if (source !== undefined) {
          for (const plugin of plugins) {
            out = plugin.virtualize(fileName, source)?.ts ?? null;
            if (out !== null) break;
          }
        }
      }
      virtualized.set(fileName, out);
      return out;
    };
    host.getSourceFile = (fileName, languageVersion, ...rest) => {
      const text = virtualText(fileName);
      return text === null
        ? getSourceFile(fileName, languageVersion, ...rest)
        : ts.createSourceFile(fileName, text, languageVersion, true);
    };
    host.readFile = (fileName) => virtualText(fileName) ?? readFile(fileName);
  }
  return ts.createProgram({
    rootNames: opts.rootNames,
    options: opts.options,
    host,
    oldProgram: opts.oldProgram,
  });
}
