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

const GATES = `parity:api:arms:throws, parity:api:blocks, parity:api:calls --no-regen,
  parity:api:calls:args --no-regen, parity:api:calls:ruby-compat --no-regen, parity:api:detached,
  parity:api:exports, parity:api:extra:gate, parity:api:inlined, parity:api:naming-shape --all,
  parity:api:params, parity:api:parents, parity:api:pins, parity:api:pins:ledger,
  parity:api:predicates, parity:api:reasons, parity:api:sends, parity:class-paths:check,
  parity:import-cycles, parity:lint:counts, parity:promises --all, parity:api:returns --gate,
  parity:test --check, parity:test:assertions, parity:test:ratchet --package fixture-gem`;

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

  const git = (cwd: string, ...args: string[]) => run("git", [...IDENTITY, ...args], { cwd });
  const parity = (command: string, cwd = root, input = "") => {
    const running = run("node", [BIN, ...command.split(" ")], {
      cwd,
      env: { ...process.env, CI: "", PARITY_OUTPUT_DIR: "", PARITY_CACHE_DIR: `${root}/.cache` },
    });
    running.child.stdin?.end(input);
    return running
      .catch((e: { code: number; stdout: string; stderr: string }) => e)
      .then((r) => ({ code: "code" in r ? r.code : 0, output: r.stdout + r.stderr }));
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
    for (const name of ["eslint", "prettier", "tsx", "typescript-eslint", ".bin"])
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
      await git(repo, "init", "--quiet");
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
      output: expect.stringContaining("Overall: 3/3 methods (100%)"),
    });
    const tests = await parity("test");
    expect(tests).toEqual({ code: 0, output: expect.stringContaining("Overall: 1/1 tests") });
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
    const greeter = { tsPath: "lib/greeter.ts", methodsMatched: 3, testsMatched: 1 };
    expect(summary.files).toEqual([expect.objectContaining(greeter)]);
    const scoped = await parity("comparison --package fixture-gem");
    expect(scoped).toEqual({ code: 0, output: expect.stringContaining("assertions: exit 0") });
    expect((await git(root, "status", "--porcelain")).stdout).toBe("");
  }, 180_000);

  it("compares a changed package once, and stops a push that has no passing run", async () => {
    await fs.appendFile(path.join(root, "lib/greeter.ts"), "export type Name = string;\n");
    await git(root, "commit", "--quiet", "--all", "--message", "change");
    const head = (await git(root, "rev-parse", "HEAD")).stdout.trim();
    const push = `refs/heads/x ${head} refs/heads/x ${"0".repeat(40)}\n`;
    const { code, output } = await parity("pre-push", root, push);
    expect([code, output]).toEqual([1, expect.stringContaining("not passed on this fixture-gem")]);
    const changed = await parity("changed");
    expect(changed).toEqual({ code: 0, output: expect.stringContaining("fixture-gem") });
    expect((await parity("pre-push", root, push)).code).toBe(0);
    expect((await parity("changed")).output).not.toContain("ts-api: exit");
  }, 180_000);

  it("reds a gate on a new finding", async () => {
    await fs.appendFile(
      path.join(root, "lib/greeter.ts"),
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
