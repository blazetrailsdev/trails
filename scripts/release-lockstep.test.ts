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
  "pr create" | "api --silent") printf '%s\n' "$@" > "$CREATED" ;;
esac
`;
  const NODE = `#!/bin/bash
echo "$*" > packages/trails/bumped
git add packages/trails/bumped
`;

  async function bump(
    packages: Record<string, object>,
    existing = "",
    open: Record<string, object> = {},
  ) {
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
      if (existing !== "") {
        await git("switch", "-qc", "ci/release-version-2.0.0");
        for (const [name, manifest] of Object.entries(open)) {
          await writeFile(
            path.join(repo, "packages", name, "package.json"),
            JSON.stringify(manifest),
          );
        }
        await git("commit", "-qam", "bump", "--allow-empty");
        await git("push", "-q", "origin", "HEAD");
        await git("switch", "-q", "main");
        await git("branch", "-qD", "ci/release-version-2.0.0");
      }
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
    ["every public package is at the version", { dev, trails }],
    ["main has moved to another version", { added: late, trails: { version: "3.0.0" } }],
  ])("opens none when %s", async (_name, packages) => {
    const { pushed, bumped, pr } = await bump(packages);
    expect({ pushed, bumped, pr }).toEqual({ pushed: "", bumped: null, pr: null });
  });

  it("asks only for an open PR, so a late package after a merged one gets its own", async () => {
    const script = await readFile(path.join(RELEASE, "open-version-bump-pr.sh"), "utf8");
    expect(script).toContain('gh pr list --head "$branch" --state open ');
  });

  it("leaves an open PR that bumps every late package alone", async () => {
    const { stdout, bumped, pr } = await bump({ added: late, trails }, "12", { added: trails });
    expect(stdout).toContain("#12 already bumps to 2.0.0\n");
    expect({ bumped, pr }).toEqual({ bumped: null, pr: null });
  });

  it("adds a second late package to the open PR", async () => {
    const packages = { added: late, extra: late, trails };
    const { bumped, pr } = await bump(packages, "12", { added: trails });
    expect(bumped).toBe("scripts/release/version.mts 2.0.0\n");
    expect(pr).toContain("--method\nPATCH\nrepos/{owner}/{repo}/pulls/12\n");
    expect(pr).toContain("packages/added packages/extra.");
  });
});

describe("tag-release.sh", () => {
  async function tag(tagged: "earlier" | "no" | "unknown") {
    const dir = await mkdtemp(path.join(tmpdir(), "release-tag-"));
    const repo = path.join(dir, "repo");
    const git = (...args: string[]) =>
      run("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo });
    try {
      await mkdir(path.join(repo, "packages/trails"), { recursive: true });
      await writeFile(path.join(repo, "packages/trails/package.json"), '{"version":"2.0.0"}');
      await writeFile(path.join(dir, "gh"), '#!/bin/sh\necho "gh $*"\n', { mode: 0o755 });
      await run("git", ["init", "-q", "--bare", path.join(dir, "origin.git")]);
      await git("init", "-qb", "main");
      await git("remote", "add", "origin", path.join(dir, "origin.git"));
      await git("add", ".");
      await git("commit", "-qm", "release");
      if (tagged === "earlier") {
        await git("tag", "v2.0.0");
        await git("push", "-q", "origin", "v2.0.0");
      }
      await git("commit", "-qm", "late", "--allow-empty");
      if (tagged === "unknown") {
        const { stdout: real } = await run("which", ["git"]);
        const stub = `#!/bin/sh\n[ "$1" != ls-remote ] || exit 128\nexec ${real.trim()} "$@"\n`;
        await writeFile(path.join(dir, "git"), stub, { mode: 0o755 });
      }
      const sha = (await git("rev-parse", "HEAD")).stdout.trim();
      const output = path.join(dir, "output");
      const { stdout } = await run("bash", [path.join(RELEASE, "tag-release.sh")], {
        cwd: repo,
        env: {
          ...process.env,
          PATH: `${dir}:${process.env.PATH}`,
          GITHUB_SHA: sha,
          GITHUB_OUTPUT: output,
        },
      });
      const at = (await git("ls-remote", "--tags", "origin")).stdout.split("\t")[0];
      return { stdout, moved: at === sha, output: await readFile(output, "utf8") };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  it("tags a new version and dispatches its release", async () => {
    const { stdout, moved, output } = await tag("no");
    expect({ moved, output }).toEqual({ moved: true, output: "version=2.0.0\n" });
    expect(stdout).toContain("gh workflow run release.yml --ref v2.0.0\n");
  });

  it("fails when it cannot read the remote's tags", async () => {
    await expect(tag("unknown")).rejects.toMatchObject({ code: 128, stdout: "" });
  });

  it("hands the bump job a version that an earlier commit was tagged with", async () => {
    expect(await tag("earlier")).toEqual({
      stdout: "v2.0.0 already exists; nothing to tag\n",
      moved: false,
      output: "version=2.0.0\n",
    });
  });
});
