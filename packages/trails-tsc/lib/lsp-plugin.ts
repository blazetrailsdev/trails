import type ts from "typescript-5";
import * as fs from "node:fs";
import * as path from "node:path";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { loadModelsPlugin, MODELS_PLUGIN } from "./models-plugins.js";
import { tseLines, tsePosition } from "@blazetrails/tsc-core";
import { promiseConditionDiagnostics } from "./promise-conditions.js";
import { shimScope, virtualizeTse, virtualizeTseWithDeltas, type TseScope } from "./plugins/tse.js";

interface PluginCreateInfo {
  languageService: ts.LanguageService;
  languageServiceHost: ts.LanguageServiceHost;
  project: {
    getCurrentDirectory(): string;
    markAsDirty?(): void;
    refreshDiagnostics?(): void;
    projectService?: { logger?: { info(message: string): void } };
  };
  config: { viewsDir?: string; outDir?: string; schema?: string };
}

export function init(modules: { typescript: typeof ts }): {
  create(info: PluginCreateInfo): ts.LanguageService;
  getExternalFiles(project: { getCurrentDirectory(): string }): string[];
} {
  const tsLib = modules.typescript;
  const viewsRootByCwd = new Map<string, string>();

  const virtualize = (content: string, scope?: TseScope): string => {
    try {
      return virtualizeTse(content, scope);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return `const __tseFailure: never = ${JSON.stringify(msg)}; export default __tseFailure;\n`;
    }
  };

  const inferKindFromExt = (p: string): ts.ScriptKind => {
    const lower = p.toLowerCase();
    if (lower.endsWith(".d.ts") || lower.endsWith(".d.mts") || lower.endsWith(".d.cts"))
      return tsLib.ScriptKind.TS;
    const dot = lower.lastIndexOf(".");
    if (dot < 0) return tsLib.ScriptKind.Unknown;
    const e = lower.slice(dot);
    return e === ".ts" || e === ".mts" || e === ".cts"
      ? tsLib.ScriptKind.TS
      : e === ".tsx"
        ? tsLib.ScriptKind.TSX
        : e === ".js" || e === ".mjs" || e === ".cjs"
          ? tsLib.ScriptKind.JS
          : e === ".jsx"
            ? tsLib.ScriptKind.JSX
            : e === ".json"
              ? tsLib.ScriptKind.JSON
              : tsLib.ScriptKind.Unknown;
  };

  return {
    create(info) {
      const cwd = info.project.getCurrentDirectory();
      viewsRootByCwd.set(cwd, path.resolve(cwd, info.config.viewsDir ?? "app/views"));
      const outViews = path.resolve(cwd, info.config.outDir ?? ".trails", "views");
      const host = info.languageServiceHost;
      const origReadFile = host.readFile?.bind(host);
      const origGetSnapshot = host.getScriptSnapshot.bind(host);
      const origGetScriptKind = host.getScriptKind?.bind(host);

      const readTseSource = (p: string, enc?: string): string | undefined => {
        const raw = origReadFile?.(p, enc);
        if (typeof raw === "string") return raw;
        try {
          return fs.readFileSync(p, "utf8");
        } catch {
          return undefined;
        }
      };

      const scopeOf = (p: string): TseScope | undefined => {
        const shim = path.join(outViews, path.relative(viewsRootByCwd.get(cwd)!, p)) + ".ts";
        let scope: TseScope | undefined;
        try {
          scope = shimScope(fs.readFileSync(shim, "utf8"));
        } catch {
          return undefined;
        }
        if (scope === undefined) return undefined;
        const relocate = (typeText: string): string =>
          typeText.replace(
            /import\("(\.[^"]+)"\)/gu,
            (_, target: string) =>
              `import(${JSON.stringify(path.resolve(path.dirname(shim), target))})`,
          );
        return {
          ...scope,
          view: relocate(scope.view),
          assigns: scope.assigns === undefined ? undefined : relocate(scope.assigns),
          locals: scope.locals === undefined ? undefined : relocate(scope.locals),
        };
      };

      if (origReadFile) {
        host.readFile = (p, enc) => {
          if (!p.endsWith(".tse")) return origReadFile(p, enc);
          const raw = readTseSource(p, enc);
          return raw === undefined ? undefined : virtualize(raw, scopeOf(p));
        };
      }

      const templateText = (p: string): string | undefined => {
        const orig = origGetSnapshot(p);
        return orig !== undefined ? orig.getText(0, orig.getLength()) : readTseSource(p, "utf8");
      };

      host.getScriptSnapshot = (p) => {
        if (!p.endsWith(".tse")) return origGetSnapshot(p);
        const raw = templateText(p);
        return raw === undefined
          ? undefined
          : tsLib.ScriptSnapshot.fromString(virtualize(raw, scopeOf(p)));
      };

      host.getScriptKind = (p) =>
        p.endsWith(".tse") ? tsLib.ScriptKind.TS : (origGetScriptKind?.(p) ?? inferKindFromExt(p));

      const log = (message: string): void =>
        info.project.projectService?.logger?.info(`[trails-tsc/ts-plugin] ${message}`);
      let service = info.languageService;
      new Thread(async () => {
        try {
          const plugin = await loadModelsPlugin();
          if (plugin === null) return;
          service = plugin.init({ typescript: tsLib }).create(info);
          info.project.markAsDirty?.();
          info.project.refreshDiagnostics?.();
        } catch (err) {
          log(
            `could not compose ${MODELS_PLUGIN}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      });

      const proxy: Record<string, unknown> = {};
      for (const name in info.languageService) {
        const member: unknown = info.languageService[name as keyof ts.LanguageService];
        proxy[name] =
          typeof member === "function"
            ? (...args: unknown[]) =>
                (service[name as keyof ts.LanguageService] as (...args: unknown[]) => unknown)(
                  ...args,
                )
            : member;
      }
      const templateOffsets = (
        virtual: ts.SourceFile,
      ): ((pos: number) => number | undefined) | undefined => {
        const p = virtual.fileName;
        const raw = p.endsWith(".tse") ? templateText(p) : undefined;
        if (raw === undefined) return undefined;
        let mappings;
        try {
          ({ mappings } = virtualizeTseWithDeltas(raw, scopeOf(p)));
        } catch {
          return undefined;
        }
        const lines = tseLines(mappings);
        const rawLines = raw.split("\n");
        return (pos) => {
          const at = tsePosition(lines, virtual.getLineAndCharacterOfPosition(pos));
          return (
            at && rawLines.slice(0, at.line).reduce((sum, l) => sum + l.length + 1, at.character)
          );
        };
      };
      const atTemplate = <D extends ts.Diagnostic>(diagnostics: D[]): D[] => {
        const offsets = new Map<ts.SourceFile, ReturnType<typeof templateOffsets>>();
        const move = <R extends ts.DiagnosticRelatedInformation>(d: R): R => {
          if (d.file === undefined || d.start === undefined) return d;
          if (!offsets.has(d.file)) offsets.set(d.file, templateOffsets(d.file));
          const offset = offsets.get(d.file);
          const start = offset?.(d.start);
          if (offset === undefined || start === undefined) return d;
          const end = offset(d.start + (d.length ?? 0)) ?? start;
          return { ...d, start, length: Math.max(0, end - start) };
        };
        return diagnostics.map((d) => {
          const moved = move(d);
          return d.relatedInformation
            ? { ...moved, relatedInformation: d.relatedInformation.map(move) }
            : moved;
        });
      };
      proxy.getSyntacticDiagnostics = (p: string) => atTemplate(service.getSyntacticDiagnostics(p));
      proxy.getSuggestionDiagnostics = (p: string) =>
        atTemplate(service.getSuggestionDiagnostics(p));
      proxy.getSemanticDiagnostics = (p: string) => {
        const found = service.getSemanticDiagnostics(p);
        const program = p.endsWith(".tse") ? service.getProgram() : undefined;
        const sourceFile = program?.getSourceFile(p);
        if (program === undefined || sourceFile === undefined) return atTemplate(found);
        const conditions = promiseConditionDiagnostics(
          tsLib,
          sourceFile,
          program.getTypeChecker(),
        ).filter((c) => !found.some((d) => d.code === c.code && d.start === c.start));
        return atTemplate([...found, ...conditions]);
      };
      return proxy as unknown as ts.LanguageService;
    },

    getExternalFiles(project) {
      const cwd = project.getCurrentDirectory();
      return listTseFiles(viewsRootByCwd.get(cwd) ?? path.resolve(cwd, "app/views"));
    },
  };
}

function listTseFiles(dir: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTseFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".tse")) out.push(full);
  }
  return out.sort();
}

export default init;
