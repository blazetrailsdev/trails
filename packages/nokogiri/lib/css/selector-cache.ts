import { CSS } from "../namespaces.js";
import type { XPathVisitor } from "./xpath-visitor.js";

type Namespaces = XPathVisitor["namespaces"];
type Key = readonly [selector: string, config: ReturnType<XPathVisitor["config"]>];

let cache = new Map<Key, string[]>();
/** @perf 6x — PERMANENT */
const _keys = new Map<string, Key[]>();

/** @perf 6x — PERMANENT */
function _sameNamespaces(a: Namespaces, b: Namespaces): boolean {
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
    cache.set(key, value);
    return value;
  },

  clearCache(createNewObject = false): void {
    _keys.clear();
    if (createNewObject) {
      cache = new Map();
    } else {
      cache.clear();
    }
  },

  key({ selector, visitor }: { selector: string; visitor: XPathVisitor }): Key {
    const config = visitor.config();
    let interned = _keys.get(selector);
    if (interned === undefined) _keys.set(selector, (interned = []));
    for (const key of interned) {
      const other = key[1];
      if (
        other.builtins === config.builtins &&
        other.doctype === config.doctype &&
        other.prefix === config.prefix &&
        _sameNamespaces(other.namespaces, config.namespaces)
      ) {
        return key;
      }
    }
    const key: Key = [
      selector,
      { ...config, namespaces: config.namespaces && { ...config.namespaces } },
    ];
    interned.push(key);
    return key;
  },
};

CSS.SelectorCache = SelectorCache;
