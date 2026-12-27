import * as path from "path";
import { access, readFile, writeFile } from "fs/promises";
import { main as compare } from "@blazetrails/app-parity/app-compare";
import { SURFACES } from "@blazetrails/app-parity/config";
import { RAILS_MANIFEST, loadApp } from "@blazetrails/app-parity/load-config";
import { OUTPUT_DIR } from "./api-compare/config.js";
import { buildRailsManifest, packageScores } from "./api-compare/readiness-manifest.js";
import type { Comparison } from "./api-compare/readiness-manifest.js";
import { libPathsFromConfig, packageDir } from "./config.js";
import { ROOT_DIR, parityConfig } from "./root.js";
import type { ApiManifest } from "./types.js";
import { UNPORTED_FILES } from "./unported-files/index.js";

export const description = "API and test parity for a ported Rails application";

/** The apps `pnpm parity:app <name>` knows, by the config each keeps. */
export const APP_CONFIGS: Readonly<Record<string, string>> = {
  writebook: "examples/electron-writebook/parity.config.ts",
};

async function writeRailsManifest(): Promise<void> {
  const read = async (name: string): Promise<unknown> =>
    JSON.parse(await readFile(path.join(OUTPUT_DIR, name), "utf-8").catch(() => "null"));
  const ruby = (await read("rails-api.json")) as ApiManifest | null;
  const comparison = (await read("api-comparison.json")) as Comparison | null;
  if (ruby === null || comparison === null || comparison.scopedTo !== null) {
    throw new Error("the Rails manifest needs the outputs of a whole pnpm parity:api run");
  }
  const libPaths = libPathsFromConfig(parityConfig, ROOT_DIR);
  const manifest = buildRailsManifest(ruby, comparison, libPaths, ROOT_DIR);
  const npmNames = await Promise.all(
    parityConfig.packages.map(async (unit) => {
      const file = path.join(ROOT_DIR, packageDir(unit), "package.json");
      return [unit.name, (JSON.parse(await readFile(file, "utf-8")) as { name: string }).name];
    }),
  );
  manifest.packages = packageScores(comparison, Object.fromEntries(npmNames), UNPORTED_FILES);
  await writeFile(RAILS_MANIFEST, JSON.stringify(manifest));
}

export async function main(args: string[]): Promise<number> {
  if (args.join() === "--manifest") {
    await writeRailsManifest();
    return 0;
  }
  const named = args.filter(
    (arg, i) => !arg.startsWith("-") && !/^\d/.test(arg) && args[i - 1] !== "--level",
  );
  const name = named.find((arg) => !SURFACES.some((s) => s === arg)) ?? "writebook";
  if (!Object.hasOwn(APP_CONFIGS, name)) {
    throw new Error(`unknown app ${name}; known: ${Object.keys(APP_CONFIGS).join(", ")}`);
  }
  const rest = args.filter((arg) => arg !== name);
  const app = await loadApp(path.join(ROOT_DIR, APP_CONFIGS[name]));
  await access(app.rubyRoot).catch(() => {
    throw new Error(
      `${path.relative(ROOT_DIR, app.rubyRoot)} is not vendored; run pnpm vendor:fetch`,
    );
  });
  if (app.manifest === RAILS_MANIFEST) {
    if (rest.includes("--readiness")) await writeRailsManifest();
    else app.manifest = undefined;
  }
  return compare(app, rest);
}
