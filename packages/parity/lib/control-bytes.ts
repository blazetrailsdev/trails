import { spawnSync } from "child_process";
import * as path from "path";
import { ROOT_DIR } from "./root.js";

export const description = "fail on a raw control byte in a tracked file, or in the paths given";

export function main(argv: string[]): number {
  const script = path.join(import.meta.dirname, "check-control-bytes.sh");
  return spawnSync("bash", [script, ...argv], { cwd: ROOT_DIR, stdio: "inherit" }).status ?? 1;
}
