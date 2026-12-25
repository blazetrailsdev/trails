export const trailsI18n: { resolve?: () => string } = {};

export function stubTrailsI18n(original: typeof import("node:module")) {
  const createRequire = (url: string | URL) => {
    const require = original.createRequire(url);
    const resolve = (id: string, options?: { paths?: string[] }) =>
      id === "@blazetrails/trails-i18n/package.json" && trailsI18n.resolve != null
        ? trailsI18n.resolve()
        : require.resolve(id, options);
    return Object.assign((id: string) => require(id) as unknown, require, { resolve });
  };
  return { ...original, createRequire, default: { ...original, createRequire } };
}
