/**
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function syncBuiltinLoader(): ((id: string) => unknown) | null {
  const proc = (globalThis as { process?: { getBuiltinModule?(id: string): unknown } }).process;
  const getBuiltinModule = proc?.getBuiltinModule;
  if (typeof getBuiltinModule !== "function") return null;
  return (id) => getBuiltinModule.call(proc, id);
}
