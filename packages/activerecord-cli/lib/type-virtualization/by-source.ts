import type * as ts from "./ts-ast.js";

/** @noRailsEquivalent PERMANENT */
export function bySource<T, K extends object = ts.SourceFile>(read: (sourceFile: K) => T) {
  const cache = new WeakMap<K, { value: T }>();
  return (sourceFile: K): T => {
    const cached = cache.get(sourceFile);
    if (cached) return cached.value;
    const value = read(sourceFile);
    cache.set(sourceFile, { value });
    return value;
  };
}
