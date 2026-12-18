import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "release/bootstrap-packages.sh",
);

const STUB = (log: string) => `#!/usr/bin/env bash
echo "$(basename "$0") $*" >> ${log}
case "$(basename "$0") $1" in
  "git describe") echo v0.1.0 ;;
  "git status") ;;
  "curl "*) echo 200 ;;
  "npm "*) echo "npm asked for auth" >&2; exit 1 ;;
esac
`;

async function bootstrap(args: string[], trusted: string[]) {
  const dir = await mkdtemp(path.join(tmpdir(), "release-bootstrap-"));
  try {
    const bin = path.join(dir, "bin");
    const log = path.join(dir, "calls.log");
    await mkdir(bin);
    await mkdir(path.join(dir, "scripts/release"), { recursive: true });
    await copyFile(SCRIPT, path.join(dir, "scripts/release/bootstrap-packages.sh"));
    for (const name of ["a", "b"]) {
      await mkdir(path.join(dir, "packages", name), { recursive: true });
      await writeFile(
        path.join(dir, "packages", name, "package.json"),
        JSON.stringify({ name: `@blazetrails/${name}` }),
      );
    }
    for (const tool of ["git", "curl", "npm"]) {
      await writeFile(path.join(bin, tool), STUB(log));
      await chmod(path.join(bin, tool), 0o755);
    }
    const state = path.join(dir, "trusted");
    await writeFile(state, trusted.map((n) => `${n}\n`).join(""));
    const stdout = await new Promise<string>((resolve, reject) =>
      execFile(
        "bash",
        [
          "-c",
          'PATH="$1:$PATH" TRUSTED_STATE="$2" exec bash "${@:3}"',
          "_",
          bin,
          state,
          path.join(dir, "scripts/release/bootstrap-packages.sh"),
          ...args,
        ],
        (error, out, err) => (error ? reject(new Error(`${out}${err}`)) : resolve(out)),
      ),
    );
    const calls = (await readFile(log, "utf8")).split("\n");
    return { stdout, npm: calls.filter((c) => c.startsWith("npm ")) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("bootstrap-packages.sh", () => {
  const all = ["@blazetrails/a", "@blazetrails/b"];

  it("asks npm nothing when nothing is new and every Trusted Publisher is confirmed", async () => {
    const { stdout, npm } = await bootstrap([], all);
    expect(npm).toEqual([]);
    expect(stdout).toContain("npm is not asked anything");
  });

  it("asks npm nothing on a dry run, and names the packages a real run would check", async () => {
    const { stdout, npm } = await bootstrap(["--dry-run"], ["@blazetrails/a"]);
    expect(npm).toEqual([]);
    expect(stdout).toContain("Trusted Publisher not yet confirmed for: @blazetrails/b");
  });
});
