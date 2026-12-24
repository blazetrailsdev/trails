import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(import.meta.dirname, "../lib/lint-rewritten-files.sh");

let repo: string;

function git(...args: string[]): string {
  const id = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null"];
  return execFileSync("git", [...id, ...args], { cwd: repo, encoding: "utf8" }).trim();
}

function run(stub: string): { status: number | null; output: string } {
  const eslint = path.join(repo, "node_modules/.bin/eslint");
  fs.mkdirSync(path.dirname(eslint), { recursive: true });
  fs.writeFileSync(eslint, `#!/usr/bin/env bash\n${stub}\n`, { mode: 0o755 });
  const sha = git("rev-parse", "HEAD");
  const { status, stdout, stderr } = spawnSync("bash", [SCRIPT, "rebase"], {
    cwd: repo,
    encoding: "utf8",
    input: `${sha} ${sha}\n`,
    env: { ...process.env, NODE_OPTIONS: "--no-deprecation" },
  });
  return { status, output: stdout + stderr };
}

beforeEach(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), "lint-rewritten-"));
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "root");
  fs.writeFileSync(path.join(repo, "a.ts"), "export const a = 1;\n");
  git("add", "a.ts");
  git("commit", "-q", "-m", "a");
});

afterEach(() => {
  fs.rmSync(repo, { recursive: true, force: true });
});

describe("lint-rewritten-files.sh", () => {
  it("reports a clean lint on exit 0", () => {
    const { status, output } = run("exit 0");
    expect(status).toBe(0);
    expect(output).toContain("rewritten files lint clean");
    expect(output).not.toContain("LINT ERRORS");
    expect(output).not.toContain("DID NOT COMPLETE");
  });

  it("runs where parity.config.ts does not load", () => {
    const bin = path.resolve(SCRIPT, "../../bin/parity.js");
    fs.writeFileSync(path.join(repo, "parity.config.ts"), 'throw new Error("x");');
    expect(spawnSync("node", [bin, "lint:rewritten", "amend"], { cwd: repo }).status).toBe(0);
  });

  it("reports lint errors on exit 1", () => {
    const { status, output } = run("exit 1");
    expect(status).toBe(0);
    expect(output).toContain("LINT ERRORS");
    expect(output).not.toContain("DID NOT COMPLETE");
  });

  it.each([
    ["a fatal error", "exit 2", 2],
    ["a process killed by a signal", "kill -ABRT $$", 134],
  ])("reports %s as a lint that did not complete", (_, stub, code) => {
    const { status, output } = run(stub);
    expect(status).toBe(0);
    expect(output).toContain(`DID NOT COMPLETE (eslint exit status ${code})`);
    expect(output).toContain("The 1 rewritten file(s) are unchecked");
    expect(output).not.toContain("LINT ERRORS");
    expect(output).not.toContain("lint clean");
  });

  it("raises the heap limit and keeps the caller's NODE_OPTIONS", () => {
    expect(run('echo "options: $NODE_OPTIONS"').output).toContain(
      "options: --no-deprecation --max-old-space-size=10240",
    );
  });
});
