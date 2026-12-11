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

/** @noRailsEquivalent PERMANENT */
export function autoloadPlugin(): Plugin {
  return {
    name: "trails:autoload",
    enforce: "post",

    config(config) {
      return { test: { env: { TRAILS_AUTOLOAD_TABLE: config.test?.root ?? config.root ?? "." } } };
    },

    configResolved(config) {
      (globalThis as Record<symbol, string>)[
        Symbol.for("@blazetrails/vite-server-trails:autoload-root")
      ] = config.root;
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
