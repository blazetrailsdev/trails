import type { Plugin } from "vite";

const AUTOLOAD = "virtual:trails/autoload";
const AUTOLOAD_FILE = "/.trails/autoload.virtual.js";
const ENVIRONMENT = /\/config\/environment\.[jt]s$/;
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

const ROOT = Symbol.for("@blazetrails/vite-server-trails:autoload-root");

/** @noRailsEquivalent PERMANENT */
export function autoloadPlugin(): Plugin {
  let root: string | undefined;
  return {
    name: "trails:autoload",
    enforce: "post",

    config(config) {
      const appRoot = (config as { test?: { root?: string } }).test?.root ?? config.root ?? ".";
      return { test: { env: { TRAILS_AUTOLOAD_TABLE: appRoot } } } as Record<string, unknown>;
    },

    configResolved(config) {
      root = config.root;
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
      return [
        'import { registerCompiledFiles, setLoadImporter } from "@blazetrails/ruby-compat/load";',
        "setLoadImporter((url) => import(/* @vite-ignore */ url));",
        `registerCompiledFiles(${JSON.stringify(id.slice(0, id.lastIndexOf("/")))}, import.meta.glob(${JSON.stringify(patterns)}));`,
        "",
      ].join("\n");
    },

    transform(code, id) {
      const file = id.replace(/\?.*$/, "");
      if (!ENVIRONMENT.test(file) || file.includes("/node_modules/")) return null;
      return { code: `import ${JSON.stringify(AUTOLOAD)};${code}`, map: null };
    },
  };
}
