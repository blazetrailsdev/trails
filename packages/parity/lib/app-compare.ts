import * as path from "path";
import { access } from "fs/promises";
import { main as compare } from "@blazetrails/app-parity/app-compare";
import { SURFACES } from "@blazetrails/app-parity/config";
import { loadApp } from "@blazetrails/app-parity/load-config";
import { ROOT_DIR } from "./root.js";

export const description = "API and test parity for a ported Rails application";

/** The apps `pnpm parity:app <name>` knows, by the config each keeps. */
export const APP_CONFIGS: Readonly<Record<string, string>> = {
  writebook: "examples/electron-writebook/parity.config.ts",
};

export async function main(args: string[]): Promise<number> {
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
  return compare(app, rest);
}
