import { spawnSync } from "child_process";
import * as path from "path";
import { ROOT_DIR } from "./root.js";

export const description = "lint the files a rebase (from git's stdin) or a `merge` rewrote";

/**
 * The post-rewrite hook passes git's argument and stdin through. The post-merge hook
 * passes `merge`, and the commits are ORIG_HEAD and HEAD.
 */
export function main(argv: string[]): number {
  const script = path.join(import.meta.dirname, "lint-rewritten-files.sh");
  const options = { cwd: ROOT_DIR, encoding: "utf8" } as const;
  if (argv[0] !== "merge")
    return spawnSync("bash", [script, ...argv], { ...options, stdio: "inherit" }).status ?? 1;
  const merged = spawnSync("git", ["rev-parse", "ORIG_HEAD", "HEAD"], options);
  if (merged.status !== 0) return 0;
  const input = `${merged.stdout.trim().replace("\n", " ")}\n`;
  const { status } = spawnSync("bash", [script, "merge"], {
    ...options,
    input,
    stdio: ["pipe", "inherit", "inherit"],
  });
  return status ?? 1;
}
