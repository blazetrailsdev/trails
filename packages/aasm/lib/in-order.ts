/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _inOrder<T>(
  items: readonly T[],
  block: (item: T) => unknown,
): boolean | Promise<boolean> {
  for (const [i, item] of items.entries()) {
    const result = block(item);
    if (result instanceof Promise) {
      return result.then((value) => value !== false && _inOrder(items.slice(i + 1), block));
    }
    if (result === false) return false;
  }
  return true;
}
