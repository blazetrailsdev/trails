import { LoadError } from "./load-error.js";

/**
 * The libyaml binding `psych.so` stands behind (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:13`
 * `require 'psych.so'`): by default the npm `yaml` package, an optional
 * dependency, resolved on first use. The members are the
 * ones `Psych::Parser` reads.
 *
 * @noRailsEquivalent PERMANENT
 */
export interface PsychAdapter {
  Composer: new () => unknown;
  LineCounter: new () => unknown;
  Parser: new (onNewLine?: (offset: number) => void) => unknown;
  isAlias(node: unknown): boolean;
  isCollection(node: unknown): boolean;
  isMap(node: unknown): boolean;
  isPair(node: unknown): boolean;
  isScalar(node: unknown): boolean;
  isSeq(node: unknown): boolean;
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
