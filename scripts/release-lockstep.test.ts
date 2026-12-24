import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "release/lockstep-check.sh",
);
const run = promisify(execFile);

/** The check's answer for a release PR at 2.0.0 cut from `base`, once main holds `main`. */
async function lockstep(main: Record<string, object>) {
  const dir = await mkdtemp(path.join(tmpdir(), "release-lockstep-"));
  const git = (...args: string[]) =>
    run("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir });
  const commit = async (packages: Record<string, object>) => {
    for (const [name, manifest] of Object.entries(packages)) {
      await mkdir(path.join(dir, "packages", name), { recursive: true });
      await writeFile(path.join(dir, "packages", name, "package.json"), JSON.stringify(manifest));
    }
    await git("add", ".");
    await git("commit", "-qm", "x");
  };
  try {
    await git("init", "-qb", "main");
    await commit({ trails: { version: "1.0.0" }, dev: { version: "0.0.0", private: true } });
    await git("switch", "-qc", "release");
    await commit({ trails: { version: "2.0.0" } });
    await git("switch", "-q", "main");
    if (Object.keys(main).length > 0) await commit(main);
    return await run("bash", [SCRIPT, "release", "main"], { cwd: dir }).then(
      ({ stdout }) => ({ code: 0, stdout }),
      ({ code, stdout }) => ({ code, stdout }),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("lockstep-check.sh", () => {
  it("passes when main gained no public package since the release PR was cut", async () => {
    expect(await lockstep({ tool: { version: "0.0.0", private: true } })).toEqual({
      code: 0,
      stdout: "Every public package on main is at 2.0.0.\n",
    });
  });

  it("fails naming a package main gained at the old version", async () => {
    const { code, stdout } = await lockstep({ added: { version: "1.0.0" } });
    expect(code).toBe(1);
    expect(stdout).toContain("::error::on main but not at 2.0.0: packages/added.");
  });
});
