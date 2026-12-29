import { Ajv } from "ajv";
import { execFile } from "child_process";
import * as fs from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";
import { promisify } from "util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOT_DIR } from "../lib/root.js";

const run = promisify(execFile);
const BIN = path.join(ROOT_DIR, "packages/parity/bin/parity.js");
const IDENTITY = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"];

const GATES = `parity:api:arity, parity:api:arms:throws, parity:api:blocks, parity:api:calls --no-regen,
  parity:api:calls:args --no-regen, parity:api:calls:ruby-compat --no-regen, parity:api:dead, parity:api:detached,
  parity:api:exports, parity:api:extra:gate, parity:api:inlined, parity:api:naming-shape --all,
  parity:api:params, parity:api:parents, parity:api:pins, parity:api:pins:ledger,
  parity:api:predicates, parity:api:raises, parity:api:reasons, parity:api:sends, parity:class-paths:check,
  parity:import-cycles, parity:lint:counts, parity:promises --all, parity:api:returns --gate,
  parity:api:visibility, parity:test --check, parity:test:assertions, parity:test:ratchet --package fixture-gem`;

const GREETER_TEST = `import { describe, expect, it } from "vitest";
import { Greeter } from "../lib/greeter.js";

describe("GreeterTest", () => {
  it("greets by name", () => {
    expect(new Greeter("Ada").greet()).toBe("Hello, Ada");
  });
});
`;

describe("a repository that is one gem", () => {
  let root: string;

  const unset = { CI: "", PARITY_OUTPUT_DIR: "" };
  const env = () => ({ ...process.env, ...unset, PARITY_CACHE_DIR: `${root}/.cache` });
  const git = (cwd: string, ...args: string[]) =>
    run("git", [...IDENTITY, ...args], { cwd, env: env() });
  const settled = (running: ReturnType<typeof git>) =>
    running
      .catch((e: { code: number; stdout: string; stderr: string }) => e)
      .then((r) => ({ code: "code" in r ? r.code : 0, output: r.stdout + r.stderr }));
  const parity = (command: string, cwd = root, input = "") => {
    const running = run("node", [BIN, ...command.split(" ")], { cwd, env: env() });
    running.child.stdin?.end(input);
    return settled(running);
  };

  const readSummary = async () => {
    const file = `${root}/parity/output/comparison/package-summary.json`;
    return JSON.parse(await fs.readFile(file, "utf-8")) as { packages: object[]; files: object[] };
  };

  const reds = async (command: string, text: string) => {
    expect(await parity(command)).toEqual({ code: 1, output: expect.stringContaining(text) });
  };

  beforeAll(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), "parity-one-gem-")));
    await fs.cp(path.join(import.meta.dirname, "fixtures/one-gem"), root, { recursive: true });
    await fs.rename(path.join(root, "one-gem.eslint.mjs"), path.join(root, "eslint.config.mjs"));
    await fs.mkdir(path.join(root, "node_modules/@blazetrails"), { recursive: true });
    const tools = "eslint lint-staged prettier tsx typescript typescript-eslint .bin";
    for (const name of tools.split(" "))
      await fs.symlink(path.join(ROOT_DIR, "node_modules", name), `${root}/node_modules/${name}`);
    for (const name of ["parity", "ruby-compat"])
      await fs.symlink(`${ROOT_DIR}/packages/${name}`, `${root}/node_modules/@blazetrails/${name}`);
    await fs.mkdir(path.join(root, "test"));
    await fs.writeFile(path.join(root, "test/greeter.test.ts"), GREETER_TEST);
    await fs.writeFile(
      path.join(root, ".gitignore"),
      ".cache\nnode_modules\nvendor\nupstream\ndist\nparity/output\nparity/eslint\n*.tsbuildinfo\n",
    );
    for (const repo of [path.join(root, "upstream"), root]) {
      await git(repo, "init", "--quiet", "--initial-branch=main");
      await git(repo, "add", "--all");
      await git(repo, "commit", "--quiet", "--message", "fixture");
    }
    await git(path.join(root, "upstream"), "tag", "v1.0.0");
    await git(root, "update-ref", "refs/remotes/origin/main", "HEAD");
  });

  afterAll(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("compares its API and tests and passes every ratchet gate", async () => {
    const api = await parity("api --calls", path.join(root, "lib"));
    expect(api).toEqual({
      code: 0,
      output: expect.stringContaining("Overall: 6/6 methods (100%)"),
    });
    const tests = await parity("test");
    expect(tests).toEqual({ code: 0, output: expect.stringContaining("Overall: 1/1 tests") });
    const leftover = path.join(root, "parity/constant-residue.json");
    await fs.writeFile(leftover, '{ "excluded": [] }\n');
    await reds("class-paths --check", "parity/constant-residue.json (nothing left to record)");
    await fs.rm(leftover);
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

  it("runs the whole stack, and one package's, and writes the summary trailmap reads", async () => {
    const whole = await parity("comparison");
    expect(whole).toEqual({ code: 0, output: expect.stringContaining("test-ratchet: exit 0") });
    const summary = await readSummary();
    const schema = path.join(ROOT_DIR, "packages/parity/lib/package-summary.schema.json");
    const validate = new Ajv().compile(JSON.parse(await fs.readFile(schema, "utf-8")) as object);
    expect(validate(summary), JSON.stringify(validate.errors)).toBe(true);
    expect(summary.packages).toEqual([expect.objectContaining({ name: "fixture-gem" })]);
    const greeter = { tsPath: "lib/greeter.ts", methodsMatched: 6, testsMatched: 1 };
    expect(summary.files).toEqual([expect.objectContaining(greeter)]);
    const scoped = await parity("comparison --package fixture-gem");
    expect(scoped).toEqual({ code: 0, output: expect.stringContaining("assertions: exit 0") });
    expect((await git(root, "status", "--porcelain")).stdout).toBe("");
  }, 180_000);

  it("compares a changed package once, and pushes it without a passing run", async () => {
    await fs.appendFile(path.join(root, "lib/greeter.ts"), "export type Name = string;\n");
    await git(root, "commit", "--quiet", "--all", "--message", "change");
    const head = (await git(root, "rev-parse", "HEAD")).stdout.trim();
    const push = `refs/heads/x ${head} refs/heads/x ${"0".repeat(40)}\n`;
    expect((await parity("pre-push", root, push)).code).toBe(0);
    const changed = await parity("changed");
    expect(changed).toEqual({ code: 0, output: expect.stringContaining("fixture-gem") });
    expect((await parity("changed")).output).not.toContain("ts-api: exit");
  }, 180_000);

  it("runs each hook of the README, on a change that passes and on one that does not", async () => {
    const readme = await fs.readFile(path.join(ROOT_DIR, "packages/parity/README.md"), "utf-8");
    const hooks = [...readme.matchAll(/^`([\w-]+)`:\n\n```sh\n(.+)\n```$/gm)];
    const names = "pre-commit pre-push post-merge post-rewrite";
    expect(hooks.map((m) => m[1]).join(" ")).toBe(names);
    const install = async (only: string) => {
      for (const [, name, line] of hooks) {
        const text = `#!/bin/sh\n${only.split(" ").includes(name) ? line : ""}\n`;
        await fs.writeFile(`${root}/.git/hooks/${name}`, text, { mode: 0o755 });
      }
    };
    const write = (file: string, text: string) => fs.writeFile(path.join(root, file), text);
    const commit = async (message: string) => {
      await git(root, "add", "--all");
      return settled(git(root, "commit", "--message", message));
    };
    const says = (code: number, text: string) => ({ code, output: expect.stringContaining(text) });

    await install("pre-commit");
    await write("notes.md", "a raw \x01 byte\n");
    expect(await commit("control byte")).toEqual(says(1, "notes.md"));
    await write("notes.md", "no raw byte\n");
    await write("lib/farewell.ts", "export class Farewell {}\n");
    await fs.appendFile(`${root}/lib/index.ts`, 'export { Farewell } from "./farewell.js";\n');
    expect(await commit("class")).toEqual(says(0, "regenerated and staged"));
    const committed = (await git(root, "show", "--name-only", "--format=", "HEAD")).stdout;
    expect(committed).toContain("lib/constants.generated.ts");
    expect((await git(root, "status", "--porcelain")).stdout).toBe("");
    const wave = "/** @noRailsEquivalent PERMANENT */\nexport class Wave {}\n";
    await fs.appendFile(`${root}/lib/farewell.ts`, wave);
    expect(await commit("receipted class")).toEqual(says(0, "parity/constant-residue.json"));
    await git(root, "reset", "--quiet", "--hard", "HEAD^");

    await install("pre-push");
    const remote = path.join(root, ".cache/remote.git");
    await git(root, "init", "--quiet", "--bare", remote);
    const push = () => settled(git(root, "push", remote, "HEAD:refs/heads/x"));
    expect((await push()).code).toBe(0);
    await write("lib/farewell.ts", "export class Farewell {}\nexport const n: number = '';\n");
    await git(root, "commit", "--quiet", "--all", "--message", "type error");
    expect(await push()).toEqual(says(1, "tsc --build` fails on this tree"));
    await git(root, "reset", "--quiet", "--hard", "HEAD^");

    await install("post-merge post-rewrite");
    const lines = Array.from({ length: 9 }, (_, i) => `export const n${i} = ${i};\n`);
    const both = async (branch: string, start: string, end: string) => {
      await git(root, "switch", "--quiet", "--force-create", branch, "base");
      await write("lib/both.ts", [start, ...lines.slice(1, -1), end].join(""));
      await git(root, "commit", "--quiet", "--all", "--message", branch);
    };
    await write("lib/both.ts", lines.join(""));
    await git(root, "add", "--all");
    await git(root, "commit", "--quiet", "--message", "base");
    await git(root, "tag", "base");
    const linted = async (rewrite: (branch: string) => Promise<{ output: string }>) => {
      const outputs: string[] = [];
      for (const first of ["export const a = 1;\n", "export const = 1;\n"]) {
        await both("feature", first, lines[8]);
        await both("upstream", lines[0], "export const z = 1;\n");
        outputs.push((await rewrite("feature")).output);
      }
      await git(root, "switch", "--quiet", "main");
      return outputs;
    };
    const reports = ["files lint clean", "LINT ERRORS"].map((s) => expect.stringContaining(s));
    expect(await linted((name) => settled(git(root, "merge", "--no-edit", name)))).toEqual(reports);
    expect(await linted((name) => settled(git(root, "rebase", "upstream", name)))).toEqual(reports);
    await install("");
  }, 300_000);

  it("names the register it wrote by its path at the root", async () => {
    const pin = await parity("parity:api:pins:pin --prune");
    expect(pin).toEqual({ code: 0, output: expect.stringContaining("Wrote parity/body-pins.") });
  }, 60_000);

  it("reds a private method nothing reads, and not a hook the Ruby runtime calls", async () => {
    const file = path.join(root, "lib/greeter.ts");
    const text = await fs.readFile(file, "utf-8");
    await fs.writeFile(file, text.replace("this.tidy(greeting)", "greeting.trim()"));
    await parity("api --calls");
    const { code, output } = await parity("parity:api:dead");
    await fs.writeFile(file, text);
    expect(code).toBe(1);
    expect(output).toContain("fixture-gem unreadPrivate GREW: mark 0 → current 1");
    expect(output).toContain("Greeter#tidy (tidy)");
  }, 60_000);

  it("reds a gate on a new finding", async () => {
    const greeter = path.join(root, "lib/greeter.ts");
    const receipt = "  /** @missingRailsRaise TypeError — PERMANENT */\n";
    const text = await fs.readFile(greeter, "utf-8");
    await fs.writeFile(greeter, text.replace("  greet(", `${receipt}  greet(`));
    await fs.appendFile(
      greeter,
      "export async function later(_x: any): Promise<void> {}\nlater(1);\n",
    );
    await fs.appendFile(path.join(root, "test/greeter.test.ts"), 'it.skip("waves", () => {});\n');
    await Promise.all([
      reds("parity:promises", "no-floating-promises"),
      reds("parity:lint:counts", "no-explicit-any"),
      parity("api --calls"),
      parity("test"),
    ]);
    await reds("parity:api:extra:gate", "novel");
    await reds("parity:api:raises", "1 STALE @missingRailsRaise receipt(s)");
    await reds("parity:test:ratchet --package fixture-gem", "greeter.test.ts:9: skip with no");
  }, 60_000);

  it("lists the skips beside the source when the package sets no testRoot", async () => {
    const config = path.join(root, "parity.config.ts");
    const text = await fs.readFile(config, "utf-8");
    await fs.writeFile(config, text.replace('testRoot: "test/",', ""));
    const skip = '// PERMANENT-SKIP: upstream\nit.skip("waves", () => {});\n';
    await fs.writeFile(`${root}/lib/greeter.test.ts`, skip);
    expect((await parity("packages")).code).toBe(0);
    const upstream = [{ file: "lib/greeter.test.ts", line: 1, testName: "waves" }];
    expect((await readSummary()).packages).toMatchObject([{ permanentSkips: { upstream } }]);
  }, 60_000);

  it("refuses a command that only trails has", async () => {
    for (const name of ["pipeline:query", "stats:sync", "guards", "api:deps", "api:deps:lint"])
      await reds(name, `"${name}" runs only in the trails repository`);
  }, 60_000);
});
