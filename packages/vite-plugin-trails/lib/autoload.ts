import { env } from "@blazetrails/ruby-compat/process-adapter";
import type { ConfigEnv, Plugin, UserConfig } from "vite";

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
  "config/environment.*",
];

const ROOT = Symbol.for("@blazetrails/vite-plugin-trails:autoload-root");

type AutoloadConfig = UserConfig & { test?: { root?: string; env?: Record<string, string> } };

/** @noRailsEquivalent PERMANENT */
export interface AutoloadPlugin extends Plugin {
  config(config: UserConfig, configEnv?: Pick<ConfigEnv, "command">): AutoloadConfig;
  resolveId(source: string, importer: string | undefined): string | null;
  load(id: string): string | null;
  transform(code: string, id: string): { code: string; map: null } | null;
}

/** @noRailsEquivalent PERMANENT */
export function autoloadPlugin(
  resolveRoot?: (viteRoot: string) => string | Promise<string>,
): AutoloadPlugin {
  let root: string | undefined;
  return {
    name: "trails:autoload",
    enforce: "post",

    config(config, configEnv) {
      if (resolveRoot === undefined) return {};
      const testRoot = (config as AutoloadConfig).test?.root;
      const appRoot = testRoot ?? config.root ?? ".";
      return {
        ...(env.VITEST !== undefined && configEnv?.command === "serve" && testRoot !== undefined
          ? { root: testRoot }
          : {}),
        test: { env: { TRAILS_AUTOLOAD_TABLE: appRoot } },
      };
    },

    async configResolved(config) {
      root = resolveRoot === undefined ? config.root : await resolveRoot(config.root);
      if (resolveRoot === undefined || config.command === "build") return;
      (globalThis as Record<symbol, string>)[ROOT] = root;
    },

    closeBundle() {
      const seat = globalThis as Record<symbol, string | undefined>;
      if (seat[ROOT] === root) delete seat[ROOT];
    },

    resolveId(source, importer) {
      if (source !== AUTOLOAD || importer === undefined) return null;
      const environment = importer.replace(/\?.*$/, "");
      return `${environment.slice(0, environment.lastIndexOf("/config/"))}${AUTOLOAD_FILE}`;
    },

    load(id) {
      if (!id.endsWith(AUTOLOAD_FILE)) return null;
      const patterns = [
        "../**/*.{ts,js}",
        "!../**/*.d.ts",
        "!../**/*.test.{ts,js}",
        "!../**/node_modules/**",
        "!../*.config.{ts,js}",
        ...SKIPPED.map((dir) => `!../${dir.includes("*") ? dir : `${dir}/**`}`),
      ];
      const appRoot = id.slice(0, -AUTOLOAD_FILE.length);
      const graph = root !== undefined && appRoot.startsWith(`${root}/`) ? root : appRoot;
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
