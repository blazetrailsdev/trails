import { callerLocations, indexWith } from "@blazetrails/activesupport";
import type { CallerLocation } from "@blazetrails/activesupport/deprecation";
import { SystemCallError } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjMethod, rbProcLocation } from "@blazetrails/ruby-compat/method";
import { rbModMethodDefined } from "@blazetrails/ruby-compat/object";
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
    DISPATCH_METHODS.includes(
      (location.label ?? "")
        .replace(/ \[as .*\]$/, "")
        .split(/[.#]/)
        .at(-1)!,
    ),
  );
  const beforeDispatch = dispatch === -1 ? locations : locations.slice(0, dispatch);
  return callerSource(beforeDispatch) ?? RouteLocator.actionSource(controller.request, controller);
}

export function methodSource(owner: { prototype: object }, methodName: string): Source | null {
  if (!rbModMethodDefined(owner, methodName)) return null;

  const [file, line] = rbObjMethod(owner.prototype, methodName).sourceLocation() ?? [];
  return file != null ? { file, line: line! } : null;
}

export function blockSource(block: (...args: never[]) => unknown): Source | null {
  const [file, line] = rbProcLocation(block) ?? [];
  return file != null ? { file, line: line! } : null;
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

/** @perf 100x — PERMANENT */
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
    if (
      (parser!.isPropertyAssignment(node) || parser!.isShorthandPropertyAssignment(node)) &&
      (parser!.isIdentifier(node.name) || parser!.isStringLiteral(node.name))
    ) {
      const keyed = [...path, node.name.text];
      keyed.forEach((_, start) => (lines[keyed.slice(start).join(".")] ??= startLine(node, root)));
      if (parser!.isPropertyAssignment(node)) queue.push([node.initializer, keyed]);
    } else {
      queue.push(...childNodes(node).map((child): [Node, string[]] => [child, path]));
    }
  }
  return lines;
}

/** @noRailsEquivalent PERMANENT */
export function childNodes(node: Node): Node[] {
  const nodes: Node[] = [];
  node.forEachChild((child) => {
    nodes.push(child);
    return undefined;
  });
  return nodes;
}

/** @noRailsEquivalent PERMANENT */
export function startLine(node: Node, root: SourceFile): number {
  return root.text.slice(0, node.getStart(root)).split("\n").length;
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
