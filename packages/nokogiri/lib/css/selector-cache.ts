import { CSS } from "../namespaces.js";
import type { XPathVisitor } from "./xpath-visitor.js";

type Namespaces = XPathVisitor["namespaces"];
type Key = readonly [selector: string, config: ReturnType<XPathVisitor["config"]>];

let cache = new Map<Key, string[]>();
/** @perf 5x — PERMANENT */
const keys = new Map<string, Key[]>();

/** @perf 5x — PERMANENT */
function sameNamespaces(a: Namespaces, b: Namespaces): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  const prefixes = Object.keys(a);
  return (
    prefixes.length === Object.keys(b).length &&
    prefixes.every((prefix) => Object.hasOwn(b, prefix) && a[prefix] === b[prefix])
  );
}

export const SelectorCache = {
  get(key: Key): string[] | undefined {
    return cache.get(key);
  },

  set(key: Key, value: string[]): string[] {
    const stored = keys.get(key[0]);
    if (stored === undefined) keys.set(key[0], [key]);
    else if (!stored.includes(key)) stored.push(key);
    cache.set(key, value);
    return value;
  },

  clearCache(createNewObject = false): void {
    keys.clear();
    if (createNewObject) {
      cache = new Map();
    } else {
      cache.clear();
    }
  },

  key({ selector, visitor }: { selector: string; visitor: XPathVisitor }): Key {
    const config = visitor.config();
    const stored = keys
      .get(selector)
      ?.find(
        ([, other]) =>
          other.builtins === config.builtins &&
          other.doctype === config.doctype &&
          other.prefix === config.prefix &&
          sameNamespaces(other.namespaces, config.namespaces),
      );
    return (
      stored ?? [selector, { ...config, namespaces: config.namespaces && { ...config.namespaces } }]
    );
  },
};

CSS.SelectorCache = SelectorCache;
