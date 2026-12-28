import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
import type { Plugin, UserConfig } from "vite";

const AUTOLOAD = "virtual:trails/autoload";
/** @noRailsEquivalent PERMANENT */
export const AUTOLOAD_FILE = "/.trails/autoload.virtual.js";
const BOOT = /\/config\/(?:application|environment)\.[jt]s$/;
const SKIPPED = [
  "node_modules",
  "dist",
  ".trails",
  "tmp",
  "log",
  "storage",
  "public",
  "app/views",
  "config/environment.*",
];

const ROOT = Symbol.for("@blazetrails/vite-plugin-trails:autoload-root");

type AutoloadConfig = UserConfig & { test?: { root?: string; env?: Record<string, string> } };

/** @noRailsEquivalent PERMANENT */
export interface AutoloadPlugin extends Plugin {
  config(config: UserConfig): AutoloadConfig;
  resolveId(source: string, importer: string | undefined): string | null;
  load(id: string): string | null;
  transform(code: string, id: string): { code: string; map: null } | null;
}

/** @noRailsEquivalent PERMANENT */
export function autoloadPlugin(
  resolveRoot?: (viteRoot: string) => string | Promise<string>,
): AutoloadPlugin {
  let root: string | undefined;
  let viteRoot = "";
  const ids = new Set<string>();
  return {
    name: "trails:autoload",
    enforce: "post",

    config(config) {
      if (resolveRoot === undefined) return {};
      const appRoot = (config as AutoloadConfig).test?.root ?? config.root ?? ".";
      return { test: { env: { TRAILS_AUTOLOAD_TABLE: appRoot } } };
    },

    async configResolved(config) {
      viteRoot = config.root;
      root = resolveRoot === undefined ? config.root : await resolveRoot(config.root);
      if (resolveRoot === undefined || config.command === "build") return;
      (globalThis as Record<symbol, string>)[ROOT] = root;
    },

    closeBundle() {
      const seat = globalThis as Record<symbol, string | undefined>;
      if (seat[ROOT] === root) delete seat[ROOT];
    },

    resolveId(source, importer) {
      if (source.endsWith(AUTOLOAD_FILE) && !source.startsWith("/@fs/")) {
        const isAbsolute =
          ids.has(source) || [viteRoot, root].some((dir) => source.startsWith(`${dir}/`));
        return isAbsolute ? source : `${viteRoot}${source}`;
      }
      if (source !== AUTOLOAD || importer === undefined) return null;
      const environment = importer.replace(/\?.*$/, "");
      const id = `${environment.slice(0, environment.lastIndexOf("/config/"))}${AUTOLOAD_FILE}`;
      ids.add(id);
      return id;
    },

    load(id) {
      if (!id.endsWith(AUTOLOAD_FILE)) return null;
      const appRoot = id.slice(0, -AUTOLOAD_FILE.length);
      const graph = root !== undefined && appRoot.startsWith(`${root}/`) ? root : appRoot;
      const top = getPath().relative!(`${appRoot}/.trails`, graph);
      const patterns = [
        `${top}/**/*.{ts,js}`,
        `!${top}/**/*.d.ts`,
        `!${top}/**/*.test.{ts,js}`,
        `!${top}/**/node_modules/**`,
        ...[...new Set([top, ".."])].flatMap((dir) => [
          `!${dir}/*.config.{ts,js}`,
          ...SKIPPED.map((name) => `!${dir}/${name.includes("*") ? name : `${name}/**`}`),
        ]),
      ];
      return [
        'import { registerCompiledFiles } from "@blazetrails/ruby-compat/load";',
        'import { getPath } from "@blazetrails/ruby-compat/fs-adapter";',
        `const root = getPath().pathToFileURL(${JSON.stringify(graph)}).href + "/";`,
        "const load = (url) =>",
        '  url.startsWith(root) && !url.slice(root.length).includes("node_modules/")',
        "    ? import(/* @vite-ignore */ url)",
        "    : undefined;",
        `registerCompiledFiles(${JSON.stringify(`${appRoot}/.trails`)}, import.meta.glob(${JSON.stringify(patterns)}), load);`,
        "",
      ].join("\n");
    },

    transform(code, id) {
      const file = id.replace(/\?.*$/, "");
      if (!BOOT.test(file) || file.includes("/node_modules/")) return null;
      return { code: `import ${JSON.stringify(AUTOLOAD)};${code}`, map: null };
    },
  };
}
