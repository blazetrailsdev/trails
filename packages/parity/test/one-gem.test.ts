import { execFile } from "child_process";
import { appendFile, cp, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { promisify } from "util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOT_DIR } from "../lib/root.js";

const run = promisify(execFile);
const BIN = path.join(ROOT_DIR, "packages/parity/bin/parity.js");
const IDENTITY = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"];

const GATES = `parity:api:arms:throws, parity:api:blocks, parity:api:calls --no-regen,
  parity:api:calls:args --no-regen, parity:api:calls:ruby-compat --no-regen, parity:api:detached,
  parity:api:exports, parity:api:extra:gate, parity:api:inlined, parity:api:naming-shape --all,
  parity:api:params, parity:api:parents, parity:api:pins, parity:api:pins:ledger,
  parity:api:predicates, parity:api:reasons, parity:api:sends, parity:class-paths:check,
  parity:import-cycles, parity:lint:counts, parity:promises --all`;

const GREETER_TEST = `import { expect, it } from "vitest";
import { Greeter } from "../lib/greeter.js";

it("greets by name", () => {
  expect(new Greeter("Ada").greet()).toBe("Hello, Ada");
});
`;

describe("a repository that is one gem", () => {
  let root: string;

  const git = (cwd: string, ...args: string[]) => run("git", [...IDENTITY, ...args], { cwd });
  const parity = (command: string, cwd = root) =>
    run("node", [BIN, ...command.split(" ")], {
      cwd,
      env: { ...process.env, CI: "", PARITY_OUTPUT_DIR: "", PARITY_CACHE_DIR: `${root}/.cache` },
    }).then(
      ({ stdout, stderr }) => ({ code: 0, output: stdout + stderr }),
      (e: { code: number; stdout: string; stderr: string }) => ({
        code: e.code,
        output: e.stdout + e.stderr,
      }),
    );

  beforeAll(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), "parity-one-gem-")));
    await cp(path.join(import.meta.dirname, "fixtures/one-gem"), root, { recursive: true });
    await mkdir(path.join(root, "node_modules/@blazetrails"), { recursive: true });
    for (const name of ["eslint", "prettier", "tsx", "typescript-eslint", ".bin"])
      await symlink(path.join(ROOT_DIR, "node_modules", name), `${root}/node_modules/${name}`);
    for (const name of ["parity", "ruby-compat"])
      await symlink(`${ROOT_DIR}/packages/${name}`, `${root}/node_modules/@blazetrails/${name}`);
    await mkdir(path.join(root, "test"));
    await writeFile(path.join(root, "test/greeter.test.ts"), GREETER_TEST);
    await writeFile(
      path.join(root, ".gitignore"),
      ".cache\nnode_modules\nvendor\nupstream\ndist\nparity/output\nparity/eslint\n*.tsbuildinfo\n",
    );
    for (const repo of [path.join(root, "upstream"), root]) {
      await git(repo, "init", "--quiet");
      await git(repo, "add", "--all");
      await git(repo, "commit", "--quiet", "--message", "fixture");
    }
    await git(path.join(root, "upstream"), "tag", "v1.0.0");
    await git(root, "update-ref", "refs/remotes/origin/main", "HEAD");
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("compares its API and tests and passes every ratchet gate", async () => {
    const api = await parity("api --calls", path.join(root, "lib"));
    expect(api.output).toContain("Overall: 3/3 methods (100%)");
    expect(api.code).toBe(0);
    const tests = await parity("test");
    expect(tests.output).toContain("Overall: 1/1 tests");
    expect(tests.code).toBe(0);

    const queue = GATES.split(/,\s+/);
    const failed: string[] = [];
    const worker = async () => {
      for (let gate = queue.shift(); gate !== undefined; gate = queue.shift()) {
        const { code, output } = await parity(gate);
        if (code !== 0) failed.push(`${gate}: ${output}`);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    expect(failed).toEqual([]);
    expect((await git(root, "status", "--porcelain")).stdout).toBe("");
  }, 180_000);

  it("reds promises and lint:counts on a new finding", async () => {
    await appendFile(
      path.join(root, "lib/greeter.ts"),
      "export async function later(_x: any): Promise<void> {}\nlater(1);\n",
    );
    const [promises, counts] = await Promise.all([parity("promises"), parity("lint:counts")]);
    expect(promises.output).toContain("no-floating-promises");
    expect(promises.code).toBe(1);
    expect(counts.output).toContain("no-explicit-any");
    expect(counts.code).toBe(1);
  }, 60_000);

  it("refuses a command that only trails has", async () => {
    for (const name of ["pipeline:query", "stats:sync", "guards"]) {
      const { code, output } = await parity(name);
      expect(output).toContain(`"${name}" runs only in the trails repository`);
      expect(code).toBe(1);
    }
  }, 60_000);
});
