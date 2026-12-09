import { LoadError } from "./load-error.js";
import { SyntaxError } from "./psych/syntax-error.js";

/**
 * The libyaml binding `psych.so` stands behind (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:13`
 * `require 'psych.so'`): by default the npm `yaml` package, an optional
 * dependency, resolved on first use. Psych's own visitors read the rest of the
 * backend's members by name.
 *
 * @noRailsEquivalent PERMANENT
 */
export interface PsychAdapter {
  parse(src: string, ...options: unknown[]): unknown;
  stringify(value: unknown, ...options: unknown[]): string;
}

/**
 * The `io` `Psych::Nodes::Node#yaml` writes to
 * (`vendor/ruby/v3.3.11/ext/psych/lib/psych/nodes/node.rb:58-64`).
 *
 * @noRailsEquivalent PERMANENT
 */
export interface PsychIO {
  write(string: string): unknown;
}

const registry = new Map<string, PsychAdapter>();
let currentAdapterName: string | null = null;
let resolved: PsychAdapter | null = null;

/**
 * Seats a backend for `vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:13` `require 'psych.so'`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function registerPsychAdapter(name: string, adapter: PsychAdapter): void {
  registry.set(name, adapter);
  if (name === currentAdapterName) resolved = null;
}

let nodeAttempted = false;

interface NodeProcess {
  versions?: { node?: string };
  getBuiltinModule?(id: string): unknown;
}

function tryAutoRegisterNode(): boolean {
  if (registry.has("yaml")) return true;
  if (nodeAttempted) return false;
  nodeAttempted = true;
  try {
    const proc = (globalThis as { process?: NodeProcess }).process;
    if (!proc?.versions?.node || typeof proc.getBuiltinModule !== "function") return false;
    const nodeModule = proc.getBuiltinModule("node:module") as {
      createRequire(p: string): (id: string) => unknown;
    };
    registry.set("yaml", nodeModule.createRequire(import.meta.url)("yaml") as PsychAdapter);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the backend as `psych.rb:13`'s `require 'psych.so'` would, at the
 * call: the configured adapter, else one registered as `yaml`, else a synchronous
 * Node load of `yaml`. A miss raises the `LoadError` `vendor/ruby/v3.3.11/lib/yaml.rb:3-18`
 * re-raises.
 */
function resolve(): PsychAdapter {
  if (resolved) return resolved;
  const name = currentAdapterName;
  if (name) {
    const reg = registry.get(name);
    if (!reg) throw new LoadError(`cannot load such file -- ${name}`);
    return (resolved = reg);
  }
  if (tryAutoRegisterNode()) {
    return (resolved = registry.get("yaml")!);
  }
  throw new LoadError("cannot load such file -- yaml");
}

/**
 * Names the backend `vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:13` `require 'psych.so'` loads.
 *
 * @noRailsEquivalent PERMANENT
 */
export const psychAdapterConfig = {
  /** @noRailsEquivalent PERMANENT */
  get adapter(): string | null {
    return currentAdapterName;
  },
  /** @noRailsEquivalent PERMANENT */
  set adapter(name: string | null) {
    currentAdapterName = name;
    resolved = null;
  },
};

/**
 * The backend behind `vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:13`
 * `require 'psych.so'`, resolved at each call, so importing this module never
 * loads it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function yaml(): PsychAdapter {
  return resolve();
}

/**
 * The backend's own value parser, behind `vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:13`
 * `require 'psych.so'`. Not `Psych.parse` (`:398`), which answers a node tree.
 * libyaml reads the source's bytes (`yaml_parser_set_input_string`,
 * `vendor/ruby/v3.3.11/ext/psych/psych_parser.c:271`), so a source held as its
 * bytes is decoded here. Malformed bytes or a malformed document raise
 * `Psych::SyntaxError`, as `make_exception` does (`psych_parser.c:80-100`).
 * A `<<` key merges as Psych's `revive_hash` does on every load (see
 * {@link reviveHash}).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function parse(src: string | Uint8Array, ...options: unknown[]): unknown {
  if (src instanceof Uint8Array) {
    try {
      src = new TextDecoder("utf-8", { fatal: true }).decode(src);
    } catch {
      throw new SyntaxError(null, 0, 0, 0, "invalid leading UTF-8 octet", null);
    }
  }
  try {
    return reviveHash(resolve().parse(src, ...options), new Map());
  } catch (error) {
    const e = error as {
      message?: string;
      pos?: [number, number];
      linePos?: { line: number; col: number }[];
    };
    if (!(error instanceof Error) || !Array.isArray(e.pos)) throw error;
    const mark = e.linePos?.[0] ?? { line: 0, col: 0 };
    throw new SyntaxError(
      null,
      mark.line,
      mark.col,
      e.pos[0],
      error.message.split(" at line ")[0],
      null,
    );
  }
}

/**
 * The backend's own emitter, behind `vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:13`
 * `require 'psych.so'`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function stringify(value: unknown, ...options: unknown[]): string {
  return resolve().stringify(value, ...options);
}

function isHash(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * `Psych::Visitors::ToRuby#revive_hash`'s `<<` arm
 * (`vendor/ruby/v3.3.11/ext/psych/lib/psych/visitors/to_ruby.rb:344-380`), over
 * the backend's mapping, whose keys keep source order: a mapping is
 * `merge!`d at the key's position, a sequence of mappings is merged in
 * reverse, and any other value, or a sequence holding a non-mapping (the
 * `TypeError` rescue), stays under the `"<<"` key. A `!!str`-tagged `<<` is
 * read as the backend leaves it, a merge.
 */
function reviveHash(value: unknown, revived: Map<object, unknown>): unknown {
  if (typeof value !== "object" || value === null) return value;
  if (revived.has(value)) return revived.get(value);
  if (Array.isArray(value)) {
    const ary: unknown[] = [];
    revived.set(value, ary);
    for (const v of value) ary.push(reviveHash(v, revived));
    return ary;
  }
  if (!isHash(value)) return value;
  const hash: Record<string, unknown> = {};
  revived.set(value, hash);
  for (const [key, v] of Object.entries(value)) {
    const val = reviveHash(v, revived);
    if (key === "<<") {
      if (isHash(val)) {
        mergeBang(hash, val);
      } else if (Array.isArray(val) && val.every(isHash)) {
        const h: Record<string, unknown> = {};
        for (const each of [...val].reverse()) mergeBang(h, each);
        mergeBang(hash, h);
      } else {
        aset(hash, key, val);
      }
    } else {
      aset(hash, key, val);
    }
  }
  return hash;
}

function aset(hash: Record<string, unknown>, key: string, val: unknown): void {
  Object.defineProperty(hash, key, {
    value: val,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

function mergeBang(hash: Record<string, unknown>, other: Record<string, unknown>): void {
  for (const [key, val] of Object.entries(other)) aset(hash, key, val);
}
