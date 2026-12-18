import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  artifactName,
  baseOutputs,
  baseSha,
  downloadArtifact,
  run,
  type Runner,
} from "../lib/main-artifact.js";

let root: string;
let calls: string[][];

function fakeRunner(answers: Record<string, string | Error>): Runner {
  return async (cmd, args) => {
    calls.push([cmd, ...args]);
    const key = Object.keys(answers).find((k) => [cmd, ...args].join(" ").startsWith(k));
    const answer = key === undefined ? "" : answers[key];
    if (answer instanceof Error) throw answer;
    return answer;
  };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "main-artifact-"));
  await fs.mkdir(path.join(root, "vendor"));
  calls = [];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

describe("baseSha", () => {
  it("reads the merge commit's first parent under CI", async () => {
    await baseSha(root, { CI: "true" }, fakeRunner({}));
    expect(calls).toEqual([["git", "rev-parse", "HEAD^1"]]);
  });

  it("reads origin/main locally", async () => {
    await baseSha(root, {}, fakeRunner({}));
    expect(calls).toEqual([["git", "rev-parse", "origin/main"]]);
  });
});

describe("downloadArtifact", () => {
  it("downloads the first live artifact's run", async () => {
    const runner = fakeRunner({ "gh api": "42" });
    expect(await downloadArtifact("abc", root, root, {}, runner)).toBe(true);
    expect(calls[1]).toEqual([
      "gh",
      "run",
      "download",
      "42",
      "-n",
      artifactName("abc"),
      "-D",
      root,
    ]);
  });

  it("answers false when no live artifact exists", async () => {
    expect(await downloadArtifact("abc", root, root, {}, fakeRunner({ "gh api": "" }))).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("answers false when gh fails", async () => {
    const runner = fakeRunner({ "gh api": new Error("no auth") });
    expect(await downloadArtifact("abc", root, root, {}, runner)).toBe(false);
  });
});

describe("baseOutputs", () => {
  it("uses the downloaded artifact without a worktree", async () => {
    const runner = fakeRunner({ "git rev-parse": "abc", "git rev-list": "abc", "gh api": "42" });
    const base = await baseOutputs(["pnpm", "x"], root, { CI: "1" }, runner);
    expect(base.sha).toBe("abc");
    expect(calls.some((c) => c[1] === "worktree")).toBe(false);
    await base.dispose();
    await expect(fs.stat(base.dir)).rejects.toThrow();
  });

  it("falls back to the nearest ancestor's artifact", async () => {
    let n = 0;
    const runner: Runner = async (cmd, args, cwd, env, inherit) => {
      if (cmd === "git" && args[0] === "rev-list") return "abc\ndef";
      if (cmd === "gh" && args[0] === "api") return ++n === 2 ? "7" : "";
      return fakeRunner({ "git rev-parse": "abc" })(cmd, args, cwd, env, inherit);
    };
    const base = await baseOutputs(["pnpm", "x"], root, {}, runner);
    expect(calls).toContainEqual([
      "gh",
      "run",
      "download",
      "7",
      "-n",
      artifactName("def"),
      "-D",
      base.dir,
    ]);
    await base.dispose();
  });

  it("recomputes on a base worktree when no artifact exists", async () => {
    const runner = fakeRunner({ "git rev-parse": "abc", "gh api": "" });
    const base = await baseOutputs(["pnpm", "x"], root, {}, runner);
    expect(calls).toContainEqual(["git", "worktree", "add", "--detach", base.dir, "abc"]);
    expect(calls).toContainEqual(["pnpm", "x"]);
    await base.dispose();
    expect(calls).toContainEqual(["git", "worktree", "remove", "--force", base.dir]);
  });

  it("recomputes without the caller's PARITY_OUTPUT_DIR", async () => {
    const envs: Record<string, unknown>[] = [];
    const runner: Runner = async (cmd, args, cwd, env, inherit) => {
      if (cmd === "pnpm") envs.push(env);
      return fakeRunner({ "git rev-parse": "abc", "gh api": "" })(cmd, args, cwd, env, inherit);
    };
    const env = { KEPT: "1", PARITY_OUTPUT_DIR: "/out/thor" };
    const base = await baseOutputs(["pnpm", "x"], root, env, runner);
    expect(envs).toEqual([{ KEPT: "1", pnpm_config_verify_deps_before_run: "false" }]);
    await base.dispose();
  });

  it("resolves the workspace packages to the base worktree when recomputing", async () => {
    const checkout = async (at: string): Promise<void> => {
      const bin = path.join(at, "packages/parity/bin");
      await fs.mkdir(bin, { recursive: true });
      await fs.writeFile(path.join(bin, "parity.js"), "");
    };
    await checkout(root);
    const modules = path.join(root, "node_modules");
    await fs.mkdir(path.join(modules, "@blazetrails"), { recursive: true });
    await fs.symlink("../../packages/parity", path.join(modules, "@blazetrails/parity"));
    await fs.mkdir(path.join(modules, ".bin"));
    await fs.writeFile(
      path.join(modules, ".bin/parity"),
      '#!/bin/sh\nrealpath "$(dirname "$0")/../@blazetrails/parity/bin/parity.js"\n',
      { mode: 0o755 },
    );
    await fs.mkdir(path.join(modules, ".pnpm/tsx"), { recursive: true });
    await fs.symlink(".pnpm/tsx", path.join(modules, "tsx"));
    await fs.writeFile(path.join(modules, ".modules.yaml"), "");
    const own = path.join(root, "packages/parity/node_modules");
    await fs.mkdir(own);
    await fs.symlink("../../../node_modules/.pnpm/tsx", path.join(own, "tsx"));

    const resolved: string[] = [];
    const runner: Runner = async (cmd, args, cwd, env, inherit) => {
      if (cmd === "git" && args[1] === "add") await checkout(args[3]);
      if (cmd === "pnpm") {
        resolved.push(
          await fs.realpath(path.join(cwd, "node_modules/@blazetrails/parity")),
          await run(path.join(cwd, "node_modules/.bin/parity"), [], cwd, {
            PATH: process.env.PATH,
          }),
          await fs.realpath(path.join(cwd, "node_modules/tsx")),
          await fs.realpath(path.join(cwd, "packages/parity/node_modules/tsx")),
        );
        expect(await fs.readdir(path.join(cwd, "node_modules"))).not.toContain(".modules.yaml");
        resolved.push(await fs.realpath(cwd));
      }
      return fakeRunner({ "git rev-parse": "abc", "gh api": "" })(cmd, args, cwd, env, inherit);
    };
    const base = await baseOutputs(["pnpm", "x"], root, {}, runner);
    const baseDir = resolved.pop() ?? "";
    const store = path.join(await fs.realpath(modules), ".pnpm/tsx");
    expect(resolved).toEqual([
      path.join(baseDir, "packages/parity"),
      path.join(baseDir, "packages/parity/bin/parity.js"),
      store,
      store,
    ]);
    await base.dispose();
    expect(await fs.readdir(path.join(modules, ".pnpm"))).toEqual(["tsx"]);
  });

  it("removes the worktree when the recompute fails", async () => {
    const runner = fakeRunner({ "git rev-parse": "abc", "gh api": "", pnpm: new Error("boom") });
    await expect(baseOutputs(["pnpm", "x"], root, {}, runner)).rejects.toThrow("boom");
    expect(calls.at(-1)?.slice(0, 3)).toEqual(["git", "worktree", "remove"]);
  });
});
