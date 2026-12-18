import * as fs from "fs/promises";
import * as path from "path";
import type { ApiManifest } from "@blazetrails/parity/types";
import { OUTPUT_DIR } from "./config.js";

/**
 * The two api-compare manifests, parsed once. A gate's `main` takes them so
 * `post-compare-gates.ts` can run several gates in one process without each
 * re-reading `ts-api.json` and `rails-api.json`. Gates read them, never write.
 */
export interface Manifests {
  ts: ApiManifest;
  ruby: ApiManifest;
}

export async function loadManifests(dir = OUTPUT_DIR): Promise<Manifests> {
  const read = async (name: string) =>
    JSON.parse(await fs.readFile(path.join(dir, name), "utf-8")) as ApiManifest;
  const [ts, ruby] = await Promise.all([read("ts-api.json"), read("rails-api.json")]);
  return { ts, ruby };
}
