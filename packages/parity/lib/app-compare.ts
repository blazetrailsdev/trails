import * as path from "path";
import { main as compare } from "@blazetrails/app-parity/app-compare";
import { loadApp } from "@blazetrails/app-parity/load-config";
import { ROOT_DIR } from "./root.js";

export const description = "API and test parity for a ported Rails application";

/** The apps `pnpm parity:app <name>` knows, by the config each keeps. */
export const APP_CONFIGS: Readonly<Record<string, string>> = {
  writebook: "examples/electron-writebook/parity.config.ts",
};

export async function main(args: string[]): Promise<number> {
  const name = args.find((arg) => Object.hasOwn(APP_CONFIGS, arg)) ?? "writebook";
  const rest = args.filter((arg) => arg !== name);
  return compare(await loadApp(path.join(ROOT_DIR, APP_CONFIGS[name])), rest);
}
