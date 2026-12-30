import type * as ts from "./ts-ast.js";

/** @noRailsEquivalent PERMANENT */
export function bySource<T>(read: (sourceFile: ts.SourceFile) => T) {
  const cache = new WeakMap<ts.SourceFile, { value: T }>();
  return (sourceFile: ts.SourceFile): T => {
    const cached = cache.get(sourceFile) ?? { value: read(sourceFile) };
    cache.set(sourceFile, cached);
    return cached.value;
  };
}
