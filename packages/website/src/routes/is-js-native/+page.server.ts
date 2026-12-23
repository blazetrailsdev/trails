import * as fs from "fs/promises";
import * as path from "path";

import { REPO_ROOT } from "#lib/parity.ts";

export async function load() {
  const { version } = JSON.parse(
    await fs.readFile(path.join(REPO_ROOT, "packages/trails/package.json"), "utf8"),
  ) as { version: string };
  return { trailsVersion: version.replace("-", ".") };
}
