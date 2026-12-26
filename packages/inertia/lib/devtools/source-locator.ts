import { callerLocations, indexWith } from "@blazetrails/activesupport";
import type { CallerLocation } from "@blazetrails/activesupport/deprecation";
import { SystemCallError } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { syncBuiltinLoader } from "@blazetrails/ruby-compat/fs-adapter";
import { Trails } from "@blazetrails/trailties";
import type { CallExpression, Node, SourceFile } from "typescript/ast";
import type { Controller } from "../base-prop.js";
import { RouteLocator } from "./route-locator.js";

export interface Source {
  file: string;
  line: number;
}

type KeyLines = Record<string, number>;
type Parser = typeof import("typescript/ast") & typeof import("typescript/async");

export const DISPATCH_METHODS: readonly string[] = Object.freeze(["sendAction", "processAction"]);

let parser: Parser | null | undefined;

export function callerSource(locations: CallerLocation[] = callerLocations(1, 30)): Source | null {
  const location = locations.find((candidate) => isAppFrame(candidate));
  return location ? { file: location.absolutePath!, line: location.lineno } : null;
}

export function renderSource(locations: CallerLocation[], controller: Controller): Source | null {
  const dispatch = locations.findIndex((location) =>
    DISPATCH_METHODS.includes(baseLabel(location)),
  );
  const beforeDispatch = dispatch === -1 ? locations : locations.slice(0, dispatch);
  return callerSource(beforeDispatch) ?? RouteLocator.actionSource(controller.request, controller);
}

/** @missingRailsArgs source_location — PERMANENT */
export function methodSource(owner: object, methodName: string): Source | null {
  const method = (owner as { prototype: Record<string, unknown> }).prototype[methodName];
  return typeof method === "function" ? sourceLocation(method) : null;
}

export function blockSource(block: (...args: never[]) => unknown): Source | null {
  return sourceLocation(block);
}

export async function keySources(source: Source, keys: string[]): Promise<Record<string, Source>> {
  const lines = await keyLines(source);
  return indexWith(keys, (key: string) => ({
    file: source.file,
    line: Object.hasOwn(lines, key) ? lines[key] : source.line,
  }));
}

export async function isPrism(): Promise<boolean> {
  if (parser !== undefined) return parser !== null;

  try {
    parser = { ...(await import("typescript/ast")), ...(await import("typescript/async")) };
  } catch {
    parser = null;
  }
  return parser !== null;
}

/** @internal */
export function isAppFrame(location: CallerLocation): boolean {
  const path = location.absolutePath;
  return path != null && path.startsWith(`${Trails.root()}/`) && !path.includes("/node_modules/");
}

const linesOf = new Map<string, { text: string; lines: KeyLines }>();

/**
 * @internal
 * @missingRailsArgs collect_key_lines — PERMANENT
 */
export async function keyLines(source: Source): Promise<KeyLines> {
  try {
    if (!(await isPrism())) return {};

    const text = await File.readAsync(source.file);
    const key = `${source.file}:${source.line}`;
    const cached = linesOf.get(key);
    if (cached?.text === text) return cached.lines;

    const api = new parser!.API();
    try {
      const { sourceFile } = await api.createSourceFile(source.file, text);
      const call = outermostCall(sourceFile, source.line);
      const lines = call ? collectKeyLines(call, sourceFile) : {};
      linesOf.set(key, { text, lines });
      return lines;
    } finally {
      await api.close();
    }
  } catch (e) {
    if (!(e instanceof SystemCallError)) throw e;
    return {};
  }
}

/**
 * @internal
 * @missingRailsArgs start_line — PERMANENT
 */
export function outermostCall(root: SourceFile, line: number): CallExpression | null {
  const queue: Node[] = [root];
  for (let node = queue.shift(); node; node = queue.shift()) {
    if (parser!.isCallExpression(node) && startLine(node, root) === line) return node;

    queue.push(...childNodes(node));
  }
  return null;
}

/**
 * @internal
 * @missingRailsArgs start_line — PERMANENT
 */
export function collectKeyLines(call: CallExpression, root: SourceFile): KeyLines {
  const lines: KeyLines = {};
  const queue: [Node, string[]][] = childNodes(call).map((node) => [node, []]);
  for (let entry = queue.shift(); entry; entry = queue.shift()) {
    const [node, path] = entry;
    const key = assocKey(node);
    if (key != null) {
      const keyed = [...path, key];
      keyed.forEach((_, start) => (lines[keyed.slice(start).join(".")] ??= startLine(node, root)));
      if (parser!.isPropertyAssignment(node)) queue.push([node.initializer, keyed]);
    } else {
      queue.push(...childNodes(node).map((child): [Node, string[]] => [child, path]));
    }
  }
  return lines;
}

/** @noRailsEquivalent PERMANENT */
function assocKey(node: Node): string | null {
  if (!(parser!.isPropertyAssignment(node) || parser!.isShorthandPropertyAssignment(node))) {
    return null;
  }
  return parser!.isIdentifier(node.name) || parser!.isStringLiteral(node.name)
    ? node.name.text
    : null;
}

/** @noRailsEquivalent PERMANENT */
function childNodes(node: Node): Node[] {
  const nodes: Node[] = [];
  node.forEachChild((child) => {
    nodes.push(child);
    return undefined;
  });
  return nodes;
}

/** @noRailsEquivalent PERMANENT */
function startLine(node: Node, root: SourceFile): number {
  return root.text.slice(0, node.getStart(root)).split("\n").length;
}

/** @noRailsEquivalent PERMANENT */
function baseLabel(location: CallerLocation): string {
  return (location.label ?? "")
    .replace(/ \[as .*\]$/, "")
    .split(/[.#]/)
    .at(-1)!;
}

interface Location {
  scriptId: string;
  lineNumber: number;
  columnNumber: number;
}

const sources = new WeakMap<object, Source | null>();

/** @noRailsEquivalent PERMANENT */
function sourceLocation(iseq: object): Source | null {
  let source = sources.get(iseq);
  if (source === undefined) sources.set(iseq, (source = locate(iseq)));
  return source;
}

/** @noRailsEquivalent PERMANENT */
function locate(iseq: object): Source | null {
  const builtin = syncBuiltinLoader();
  if (!builtin) return null;

  const { Session } = builtin("node:inspector") as typeof import("node:inspector");
  const { SourceMap } = builtin("node:module") as typeof import("node:module");
  const scripts = new Map<string, { url: string; sourceMapURL?: string }>();
  const holder = globalThis as unknown as Record<string, unknown>;
  const name = "__inertiaDevtoolsIseq";
  let location: Location | undefined;

  const session = new Session();
  session.connect();
  try {
    holder[name] = iseq;
    session.on("Debugger.scriptParsed", ({ params }) => scripts.set(params.scriptId, params));
    session.post("Debugger.enable");
    session.post("Runtime.evaluate", { expression: `globalThis.${name}` }, (_error, evaluated) => {
      session.post(
        "Runtime.getProperties",
        { objectId: evaluated.result.objectId! },
        (_error, { internalProperties }) => {
          location = internalProperties?.find(({ name }) => name === "[[FunctionLocation]]")?.value
            ?.value as Location | undefined;
        },
      );
    });
  } finally {
    delete holder[name];
    session.disconnect();
  }

  const script = location && scripts.get(location.scriptId);
  if (!location || !script?.url) return null;

  const file = /^file:\/\//.test(script.url)
    ? decodeURIComponent(new URL(script.url).pathname)
    : script.url;
  const line = location.lineNumber + 1;
  if (!script.sourceMapURL) return { file, line };

  const map = sourceMap(script.sourceMapURL, file);
  if (map == null) return { file, line };
  const entry = new SourceMap(map).findEntry(location.lineNumber, location.columnNumber);
  if (!("originalSource" in entry)) return { file, line };
  return {
    file: File.expandPath(entry.originalSource.replace(/^file:\/\//, ""), File.dirname(file)),
    line: entry.originalLine + 1,
  };
}

/** @noRailsEquivalent PERMANENT */
function sourceMap(url: string, file: string): import("node:module").SourceMapPayload | null {
  const inline = /^data:[^,]*;base64,(.*)$/s.exec(url);
  if (inline) {
    return JSON.parse(
      new TextDecoder().decode(Uint8Array.from(atob(inline[1]), (c) => c.charCodeAt(0))),
    );
  }

  const path = File.expandPath(decodeURIComponent(url), File.dirname(file));
  return File.isFile(path) ? JSON.parse(File.read(path)) : null;
}

export const SourceLocator = {
  DISPATCH_METHODS,
  callerSource,
  renderSource,
  methodSource,
  blockSource,
  keySources,
  isPrism,
};
