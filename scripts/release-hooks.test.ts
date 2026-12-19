import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = promisify(execFile);

async function sh(cwd: string, cmd: string, args: string[]) {
  const env: Record<string, string | undefined> = { ...process.env, CI: "", HUSKY: "" };
  delete env.GIT_DIR;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_WORK_TREE;
  return run(cmd, args, { cwd, env, maxBuffer: 64 * 1024 * 1024, timeout: 480_000 });
}

describe("release hooks", () => {
  it(
    "let a release:version commit through in an unbuilt worktree",
    { timeout: 600_000 },
    async () => {
      const dir = await mkdtemp(path.join(tmpdir(), "release-hooks-"));
      try {
        const wt = path.join(dir, "wt");
        const remote = path.join(dir, "remote.git");
        const { stdout: head } = await sh(ROOT, "git", ["rev-parse", "HEAD"]);
        await sh(dir, "git", ["init", "--bare", "-q", remote]);
        await sh(remote, "git", ["config", "receive.shallowUpdate", "true"]);
        const { stdout: store } = await sh(ROOT, "pnpm", ["store", "path"]);
        await sh(dir, "git", ["clone", "-q", "--shared", "--no-checkout", ROOT, wt]);
        await sh(wt, "git", ["checkout", "-q", "--detach", head.trim()]);
        await sh(wt, "git", ["update-ref", "refs/remotes/origin/main", "HEAD"]);
        await sh(wt, "git", ["config", "user.name", "release-hooks"]);
        await sh(wt, "git", ["config", "user.email", "release-hooks@example.invalid"]);
        await sh(wt, "pnpm", [
          "install",
          "--offline",
          "--frozen-lockfile",
          "--store-dir",
          store.trim(),
        ]);
        expect((await sh(wt, "git", ["config", "core.hooksPath"])).stdout.trim()).toBe(".husky/_");
        await stat(path.join(wt, ".husky/_/pre-commit"));
        await stat(path.join(wt, ".husky/_/pre-push"));
        await expect(stat(path.join(wt, "packages/parity/dist"))).rejects.toThrow();

        await sh(wt, "pnpm", ["release:version", "99.0.0-rc.1"]);
        const gem = await readFile(path.join(wt, "packages/trailties/lib/gem-version.ts"), "utf8");
        expect(gem).toContain("const MAJOR = 99;");
        await sh(wt, "git", ["commit", "-qam", "chore(release): v99.0.0-rc.1"]);
        await sh(wt, "git", ["push", "-q", remote, "HEAD:refs/heads/release/v99.0.0-rc.1"]);

        const { stdout } = await sh(remote, "git", [
          "log",
          "-1",
          "--format=%s",
          "release/v99.0.0-rc.1",
        ]);
        expect(stdout.trim()).toBe("chore(release): v99.0.0-rc.1");
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
});
