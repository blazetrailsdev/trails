import { readFile } from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { COMMANDS } from "../lib/commands.js";
import { annotations, commandsOf, locate, schedule, selectGates } from "../lib/comparison.js";
import { GATES, gate, type GateStatus } from "../lib/comparison.js";
import { GATES as POST_COMPARE_GATES } from "../lib/api-compare/post-compare-gates.js";
import { parseSpec, workflowSteps } from "../lib/engine/bench/stack.js";
import { ROOT_DIR } from "../lib/root.js";

const LIB = "packages/parity/lib/";
const because = (reason: string, ...names: string[]) =>
  Object.fromEntries(names.map((name) => [name, reason]));

/** What `rails-comparison` runs and `parity comparison` does not: a step or task name, or a `lib/` invocation. */
const NOT_IN_COMMAND: Record<string, string> = {
  ...because(
    "sets the job up or hands its files on, and checks nothing",
    ...["pnpm install --frozen-lockfile --prefer-offline", "pnpm build", "Stage parity outputs"],
    ...["Fetch upstream Ruby sources", "Ruby extraction inputs", "Prune parity shared cache"],
    "Fetch origin/main and the merge base",
  ),
  ...because(
    "regenerates a file of a trails package from its vendored Ruby",
    ...["Mail parsers regeneration check", "tzinfo-data generator freshness check"],
    "devise-i18n locale generator freshness check",
    "unicode-normalize tables generator freshness check",
    "onigmo ctype generator freshness check",
  ),
  ...because(
    "runs a file of trails' scripts/, over files only trails has",
    ...["eslint-excludes", "test-names-manifest", "schema-tests", "fixtures", "models", "schema"],
  ),
  ...because(
    "lints, or feeds a lint, with a manifest one of trails' scripts/ writes",
    ...["eslint-cache.ts method-order", "eslint-cache.ts test-names"],
    "api-compare/build-rails-file-structure-manifest.ts",
  ),
  ...because(
    "diffs committed files that another gate rewrote in CI's checkout",
    ...["api-compare/lint-call-mismatches.ts --write", "ESLint exclude baselines up to date"],
    "Rails-private runtime artifact up to date",
  ),
};

/** What a scoped `parity comparison` runs and `scoped-comparison.sh` does not. */
const NOT_IN_SCRIPT = because(
  "ci.yml runs it for the two packages it audits, never scoped",
  "api-compare/receipt-audit.ts --gate",
);

const IGNORED_FLAG = /^--(?:package(?:=.*)?|no-regen|report=.*)$/;

/** One invocation of a `lib/` module, by its file and the flags that change what it checks. */
function keys([file, ...args]: string[]): string[] {
  const module = file.replace(LIB, "");
  if (args.some((a) => a.endsWith("rails-private-jsdoc.config.mjs"))) return ["rails-private"];
  if (module.endsWith("post-compare-gates.ts")) {
    const named = args.filter((a) => a.endsWith(".ts")).map((a) => path.basename(a));
    return (named.length > 0 ? named : POST_COMPARE_GATES.map(([n]) => n)).map((n) => `post/${n}`);
  }
  const flags = args.filter((a) => a.startsWith("--") && !IGNORED_FLAG.test(a));
  return [[module, ...(module === "eslint-cache.ts" ? [args[0]] : flags)].join(" ")];
}

function invocations(name: string, text: string): string[] {
  const parity = text.replace(/pnpm (parity:[\w:-]+)/g, (_, command: string) => {
    const gate = COMMANDS[command];
    return "module" in gate ? [LIB + gate.module, ...(gate.args ?? [])].join(" ") : command;
  });
  const found = [
    ...parity.matchAll(/packages\/parity\/lib\/[\w/-]+\.ts[^&|;\n)]*|eslint --no-inline[^\n]*/g),
  ].flatMap(([run]) => keys(run.trim().split(/\s+/)));
  for (const [, tool] of text.matchAll(/ruby extract-ruby-(api|tests)\.rb/g))
    found.push(`${tool === "api" ? "api" : "test"}-compare/extract-ruby-${tool}.rb`);
  return found.length > 0 ? found : [name];
}

function commandKeys(stack: "whole" | "scoped"): Set<string> {
  const runs = GATES.filter((g) => g.in === undefined || g.in === stack).flatMap((g) => g.runs);
  return new Set(
    runs.flatMap((run) => {
      const [program, ...args] = run.split(" ").filter((word) => !/^[[<]/.test(word));
      const gate = COMMANDS[program];
      if (gate && "module" in gate) return keys([gate.module, ...(gate.args ?? []), ...args]);
      return keys([program, ...args]);
    }),
  );
}

const minus = (a: Iterable<string>, b: ReadonlySet<string>): string[] =>
  [...a].filter((key) => !b.has(key)).sort();

describe("the gates of parity comparison", () => {
  it("are the rails-comparison job's, but for the ones listed with a reason", async () => {
    const workflow = await readFile(path.join(ROOT_DIR, ".github/workflows/ci.yml"), "utf8");
    const ci = new Set<string>();
    for (const { name, run } of workflowSteps(workflow, "rails-comparison")) {
      const spec = /<<'SPEC'\n([\s\S]*?)\nSPEC/.exec(run);
      if (spec)
        for (const task of parseSpec(spec[1]))
          invocations(task.id, task.command).forEach((k) => ci.add(k));
      else if (!/^node scripts\/ci\/bg-gates\.mjs (?:wait|summary)[^&\n]*$/.test(run))
        invocations(name, run).forEach((k) => ci.add(k));
    }
    const command = commandKeys("whole");
    expect(ci.size).toBeGreaterThan(50);
    expect(minus(ci, command)).toEqual(Object.keys(NOT_IN_COMMAND).sort());
    expect(minus(command, ci)).toEqual([]);
  });

  it("are scoped-comparison.sh's when scoped, but for the ones listed with a reason", async () => {
    const text = await readFile(path.join(ROOT_DIR, "scripts/ci/scoped-comparison.sh"), "utf8");
    const specs = [...text.matchAll(/<<SPEC\n([\s\S]*?)\nSPEC/g)].map(([, spec]) => spec);
    expect(specs).toHaveLength(2);
    const script = new Set(
      specs
        .flatMap((spec) => parseSpec(spec.replace(/\$(api|test)s?\//g, `${LIB}$1-compare/`)))
        .flatMap((task) => invocations(task.id, task.command)),
    );
    const command = commandKeys("scoped");
    expect(script.size).toBeGreaterThan(25);
    expect(minus(script, command)).toEqual([]);
    expect(minus(command, script)).toEqual(Object.keys(NOT_IN_SCRIPT));
  });

  it("run no file of trails' scripts/, and only gates that ship outside trails", () => {
    for (const pkg of [null, "thor"]) {
      const gates = selectGates({ pkg, trails: false });
      expect(gates.map((g) => g.id)).not.toContain("legacy");
      for (const { cmd, args } of gates.flatMap((g) => commandsOf(g, pkg, []))) {
        expect(["node", "ruby"]).toContain(cmd);
        const files = args.filter((a) => path.isAbsolute(a)).map((a) => path.relative(ROOT_DIR, a));
        expect(files.filter((file) => !file.startsWith("packages/parity/"))).toEqual([]);
        expect(args.filter((a) => a.startsWith("scripts/"))).toEqual([]);
      }
    }
  });

  it("narrow to one gate and the gates it reads, or to one post-compare script", () => {
    const ids = (only: string) => selectGates({ pkg: "thor", only }).map((g) => g.id);
    expect(ids("params")).toEqual(["ts-api", "ruby-api", "compare", "params"]);
    expect(selectGates({ pkg: "thor", only: "post-compare/a.ts" }).at(-1)?.runs).toEqual([
      "api-compare/post-compare-gates.ts [pkg] a.ts",
    ]);
    expect(() => ids("nope")).toThrow("no gate nope");
    expect(selectGates({ pkg: "activemodel" }).map((g) => g.id)).toContain("receipts");
    expect(selectGates({ pkg: "thor" }).map((g) => g.id)).not.toContain("receipts");
  });
});

describe("schedule", () => {
  it("skips what a failed gate feeds, runs an always gate, and ends the gates in listed order", async () => {
    const gates = [gate("a", "", ""), gate("b", "", ""), gate("c", "a", ""), gate("d", "c", "")];
    gates.push(gate("e", "d", "", { always: true }));
    const ended: string[] = [];
    const ran: string[] = [];
    let running = 0;
    let peak = 0;
    const statuses = await schedule(
      gates,
      2,
      async ({ id }) => {
        ran.push(id);
        peak = Math.max(peak, ++running);
        await new Promise((resolve) => setTimeout(resolve, id === "a" ? 15 : 1));
        running--;
        return id === "a" ? 1 : 0;
      },
      async ({ id }, { code, skipped }: GateStatus) => void ended.push(`${id} ${skipped ?? code}`),
    );
    expect(ran).toEqual(["a", "b", "e"]);
    expect(peak).toBe(2);
    expect(ended).toEqual(["a 1", "b 0", "c a", "d c", "e 0"]);
    expect(gates.map((g) => statuses.get(g.id)?.code)).toEqual([1, 0, 1, 1, 0]);
  });
});

describe("annotations", () => {
  const failure = (...rows: string[]) => ({ gate: "g", rows, more: 0, rerun: "" });

  it("points a ratchet row at the declaration its file holds", async () => {
    const source = await readFile(path.join(ROOT_DIR, "packages/thor/lib/base.ts"), "utf8");
    const line = source.split("\n").findIndex((l) => l.includes("function fromSuperclass(")) + 1;
    const row = "+ thor  base.ts  from_superclass  dup  (thor/base.json)";
    expect(await annotations(failure(row), null)).toEqual([
      `::error file=packages/thor/lib/base.ts,line=${line},title=g::${row}`,
    ]);
  });

  it("keeps the line a row gives, and reads a Ruby file as its port in the package named above it", async () => {
    const absolute = path.join(ROOT_DIR, "packages/thor/lib/thor.ts");
    const at = { file: "packages/thor/lib/thor.ts", line: 3 };
    expect(await locate(`${absolute}:3:4  error  bad`, null)).toEqual(at);
    const rows = failure("+ thor: mark 0 → current 1", "base.rb nothing_here → x");
    expect(await annotations(rows, null)).toEqual([
      "::error file=packages/thor/lib/base.ts,line=1,title=g::base.rb nothing_here → x",
    ]);
  });

  it("annotates the gate when no row names a file of the repository", async () => {
    expect(await annotations(failure("50% off", "and more"), "thor")).toEqual([
      "::error title=g::50%25 off%0Aand more",
    ]);
  });
});
