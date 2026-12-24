import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const RELEASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "release");
const SCRIPT = path.join(RELEASE, "lockstep-check.sh");
const run = promisify(execFile);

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

describe("apply-tag-version.sh", () => {
  async function apply(version: string) {
    const dir = await mkdtemp(path.join(tmpdir(), "release-apply-"));
    try {
      await mkdir(path.join(dir, "packages/trails"), { recursive: true });
      await writeFile(path.join(dir, "packages/trails/package.json"), '{"version":"2.0.0"}');
      await writeFile(path.join(dir, "pnpm"), '#!/bin/sh\necho "pnpm $*"\n', { mode: 0o755 });
      return await run("bash", [path.join(RELEASE, "apply-tag-version.sh"), version], {
        cwd: dir,
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      }).then(
        ({ stdout }) => ({ code: 0, stdout }),
        ({ code, stdout }) => ({ code, stdout }),
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  it("sets every public package to the released version", async () => {
    expect(await apply("2.0.0")).toEqual({ code: 0, stdout: "pnpm release:version 2.0.0\n" });
  });

  it("refuses a tag that is not the released version", async () => {
    const { code, stdout } = await apply("3.0.0");
    expect(code).toBe(1);
    expect(stdout).toBe("::error::the tag is v3.0.0, but packages/trails is at 2.0.0\n");
  });
});

describe("open-version-bump-pr.sh", () => {
  const GH = `#!/bin/bash
case "$1 $2" in
  "pr list") printf '%s' "$EXISTING" ;;
  "pr create") printf '%s\n' "$@" > "$CREATED" ;;
esac
`;
  const NODE = `#!/bin/bash
echo "$*" > packages/trails/bumped
git add packages/trails/bumped
`;

  async function bump(packages: Record<string, object>, existing = "") {
    const dir = await mkdtemp(path.join(tmpdir(), "release-bump-"));
    const repo = path.join(dir, "repo");
    const git = (...args: string[]) =>
      run("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo });
    try {
      await mkdir(path.join(dir, "bin"));
      await writeFile(path.join(dir, "bin/gh"), GH, { mode: 0o755 });
      await writeFile(path.join(dir, "bin/node"), NODE, { mode: 0o755 });
      for (const [name, manifest] of Object.entries(packages)) {
        await mkdir(path.join(repo, "packages", name), { recursive: true });
        await writeFile(
          path.join(repo, "packages", name, "package.json"),
          JSON.stringify(manifest),
        );
      }
      await run("git", ["init", "-q", "--bare", path.join(dir, "origin.git")]);
      await git("init", "-qb", "main");
      await git("remote", "add", "origin", path.join(dir, "origin.git"));
      await git("add", ".");
      await git("commit", "-qm", "x");
      const created = path.join(dir, "created");
      const { stdout } = await run(
        "bash",
        [path.join(RELEASE, "open-version-bump-pr.sh"), "2.0.0"],
        {
          cwd: repo,
          env: {
            ...process.env,
            PATH: `${path.join(dir, "bin")}:${process.env.PATH}`,
            EXISTING: existing,
            CREATED: created,
          },
        },
      );
      const pushed = await git("ls-remote", "--heads", "origin").then(({ stdout }) =>
        stdout.trim().split("\t").at(-1),
      );
      const bumped = await readFile(path.join(repo, "packages/trails/bumped"), "utf8").catch(
        () => null,
      );
      return { stdout, pushed, bumped, pr: await readFile(created, "utf8").catch(() => null) };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  const trails = { version: "2.0.0" };
  const late = { version: "1.0.0" };
  const dev = { version: "0.0.0", private: true };

  it("opens a PR naming each public package behind the release", async () => {
    const { stdout, pushed, bumped, pr } = await bump({ added: late, dev, extra: late, trails });
    expect(stdout).toContain("not at 2.0.0: packages/added packages/extra\n");
    expect(bumped).toBe("scripts/release/version.mts 2.0.0\n");
    expect(pushed).toBe("refs/heads/ci/release-version-2.0.0");
    expect(pr).toContain("--base\nmain\n--head\nci/release-version-2.0.0\n");
    expect(pr).toContain("packages/added packages/extra.");
  });

  it.each([
    ["every public package is at the version", { dev, trails }, ""],
    ["a PR for the version was already opened", { added: late, trails }, "12"],
    ["main has moved to another version", { added: late, trails: { version: "3.0.0" } }, ""],
  ])("opens none when %s", async (_name, packages, existing) => {
    const { pushed, bumped, pr } = await bump(packages, existing);
    expect({ pushed, bumped, pr }).toEqual({ pushed: "", bumped: null, pr: null });
  });
});
