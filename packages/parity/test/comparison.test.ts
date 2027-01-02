import { readFile } from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { scopesOf } from "../lib/api-compare/scope.js";
import { COMMANDS } from "../lib/commands.js";
import {
  annotations,
  commandsOf,
  locate,
  schedule,
  selectGates,
  stacksOf,
} from "../lib/comparison.js";
import { GATES, gate, type GateStatus } from "../lib/comparison.js";
import { GATES as POST_COMPARE_GATES } from "../lib/api-compare/post-compare-gates.js";
import { ROOT_DIR } from "../lib/root.js";
import { parseSpec, workflowSteps } from "./gate-stack.js";

const LIB = "packages/parity/lib/";
const because = (reason: string, ...names: string[]) =>
  Object.fromEntries(names.map((name) => [name, reason]));

const NOT_IN_COMMAND: Record<string, string> = {
  ...because(
    "sets the job up or hands its files on, and checks nothing",
    ...["pnpm install", "pnpm build", "pnpm vendor:fetch", "ruby 'print RUBY_DESCRIPTION'"],
    ...["Ruby extraction inputs", "Fetch origin/main and the merge base"],
    ...["Prune parity shared cache", "Stage parity outputs", "Parity stats", "parity-stats.ts"],
    "node packages/parity/bin/parity.js extraction-cache:touch",
  ),
  ...because(
    "regenerates a file of a trails package from its vendored Ruby",
    ...[
      "tzinfo-data",
      "devise-i18n-locales",
      "trails-i18n-locales",
      "unicode-normalize-tables",
      "onigmo-ctype",
      "sanitize-relaxed",
    ].map((name) => `pnpm vitest scripts/generate-${name}.test.ts`),
    ...["pnpm mail:parsers", "app-compare.ts --manifest"],
    "pnpm vitest packages/app-parity/test",
  ),
  ...because(
    "runs a file of trails' scripts/, or tests one, over files only trails has",
    ...["test-deps/rails-test-deps", "test-deps/build-fixture-baseline", "schema-compare/compare"]
      .concat("build-rails-test-names-manifest", "fixtures-compare/compare")
      .concat("build-rails-error-manifest")
      .map((name) => `pnpm scripts/${name}.ts`),
    "pnpm scripts/fixtures-compare/compare.ts activerecord",
    "pnpm vitest scripts/schema-compare scripts/deps/coupled-trix-pin.test.ts packages/parity/test/vendor-lock-citations.test.ts packages/parity/test/unported-live-test.test.ts packages/app-parity/test",
  ),
  ...because(
    "lints, or feeds a lint, with a manifest one of trails' scripts/ writes",
    ...["eslint-cache.ts method-order", "eslint-cache.ts test-names"],
    "api-compare/build-rails-file-structure-manifest.ts",
  ),
  ...because(
    "diffs committed files that another gate rewrote in CI's checkout",
    ...["api-compare/lint-call-mismatches.ts --write", "Ratchet baseline reseed drift"],
    ...["ESLint exclude baselines up to date", "Rails error manifest up to date"],
  ),
};

const IGNORED_FLAG = /^--(?:package(?:=.*)?|no-regen|report=.*)$/;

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

const PLUMBING = /^(?:$|\[ |cd |echo |fi$|set -|exit |node scripts\/ci\/bg-gates\.mjs )/;

function segmentKeys(name: string, text: string): string[] {
  const segment = text.trim().replace(/^(?:(?:if|then|else|do|!) )+/, "");
  const [run] = /packages\/parity\/lib\/[\w/-]+\.ts.*|eslint --no-inline.*/.exec(segment) ?? [];
  if (run !== undefined) return keys(run.replace(/\)+$/, "").split(/\s+/));
  const [, tool] = /\bparity\.js (api|test):ruby-extract$/.exec(segment) ?? [];
  if (tool) return [`${tool}-compare/extract-ruby-${tool === "api" ? "api" : "tests"}.rb`];
  if (PLUMBING.test(segment)) return [];
  const command = segment.replace(/^(?:\w+=\S+ )+/, "").replace(/ >.*/, "");
  if (!/^(?:pnpm|npx|node|ruby|bash|sh) /.test(command)) return [name];
  return [command.replace(/ (?:exec|tsx|run|-\S+)(?= |$)/g, "")];
}

function invocations(name: string, text: string): string[] {
  const parity = text.replace(/pnpm (parity:[\w:-]+)/g, (_, command: string) => {
    const gate = COMMANDS[command];
    return "module" in gate ? [LIB + gate.module, ...(gate.args ?? [])].join(" ") : command;
  });
  return parity.split(/&&|\|\|?|;|\n/).flatMap((segment) => segmentKeys(name, segment));
}

function commandKeys(): Set<string> {
  const runs = GATES.filter((g) => g.in !== "scoped")
    .flatMap((g) => g.runs)
    .map((run) => run.replace(/ [[<]\S+/g, ""));
  const spelled = (run: string) =>
    run.startsWith("parity:") ? `pnpm ${run}` : run.startsWith("eslint ") ? run : LIB + run;
  return new Set(
    runs.flatMap((run) => (run.endsWith(".rb") ? run : invocations(run, spelled(run)))),
  );
}

const minus = (a: Iterable<string>, b: ReadonlySet<string>): string[] =>
  [...a].filter((key) => !b.has(key)).sort();

describe("parseSpec", () => {
  it("reads bg-gates.mjs spec lines", () => {
    expect(parseSpec("# note\n\na: pnpm x\nb after a,c: cd d && ruby e.rb\n")).toEqual([
      { id: "a", after: [], command: "pnpm x" },
      { id: "b", after: ["a", "c"], command: "cd d && ruby e.rb" },
    ]);
    expect(() => parseSpec("not a spec line")).toThrow(/unparseable/);
  });
});

describe("the gates of parity comparison", () => {
  it("are the rails-comparison job's, but for the ones listed with a reason", async () => {
    const workflow = await readFile(path.join(ROOT_DIR, ".github/workflows/ci.yml"), "utf8");
    const ci = new Set<string>();
    for (const { name, run } of workflowSteps(workflow, "rails-comparison")) {
      const [shell, spec = ""] = run.split(/ <<'SPEC'\n|\nSPEC$/);
      for (const task of [{ id: name, command: shell }, ...parseSpec(spec)])
        for (const key of invocations(task.id, task.command)) ci.add(key);
    }
    const command = commandKeys();
    expect(minus(ci, command)).toEqual(Object.keys(NOT_IN_COMMAND).sort());
    expect(minus(command, ci)).toEqual([]);
  });

  it("are read out of every command a step chains, not the first alone", () => {
    const known = "pnpm exec tsx packages/parity/lib/api-compare/lint-deps.ts";
    for (const joint of [" && ", "; ", " || ", " | ", "\n"])
      expect(invocations("x", `${known}${joint}pnpm exec tsx scripts/new.ts --check`)).toEqual([
        "api-compare/lint-deps.ts",
        "pnpm scripts/new.ts",
      ]);
    expect(invocations("x", `${known} && diff a b`)).toEqual(["api-compare/lint-deps.ts", "x"]);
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
    expect(() => ids("params/foo")).toThrow("params has no scripts to name");
    expect(selectGates({ pkg: "activemodel" }).map((g) => g.id)).toContain("receipts");
    expect(selectGates({ pkg: "thor" }).map((g) => g.id)).not.toContain("receipts");
  });
});

describe("scopesOf", () => {
  it("holds each named package once, and rejects an unknown one", () => {
    expect(scopesOf([])).toEqual([]);
    expect(scopesOf("--package thor --package rack --package thor".split(" "))).toEqual([
      "thor",
      "rack",
    ]);
    expect(() => scopesOf(["--package", "thor", "--package", "x"])).toThrow(/got x/);
    expect(() => scopesOf(["--package", "thor", "--package", "rack", "--tighten"])).toThrow(
      /--tighten rewrites marks/,
    );
  });
});

describe("stacksOf", () => {
  const ids = (stack: { gates: { id: string }[] }) => stack.gates.map((g) => g.id);
  const once = ["dead-ports", "reasons", "legacy"];

  it("runs the gates of a run of several packages that read the whole source once, last", () => {
    const stacks = stacksOf(["thor", "rack"], { trails: true });
    expect(stacks.map((s) => s.pkgs)).toEqual([["thor"], ["rack"], ["thor", "rack"]]);
    expect(ids(stacks[2])).toEqual(once);
    for (const stack of stacks.slice(0, 2)) {
      const alone = selectGates({ pkg: stack.pkgs[0], trails: true }).map((g) => g.id);
      expect(ids(stack)).toEqual(alone.filter((id) => !once.includes(id)));
    }
    const [dead] = commandsOf(stacks[2].gates[0], "thor", []);
    expect(dead.args.slice(-4)).toEqual(["--package", "thor", "--package", "rack"]);
    expect(stacks[2].gates.flatMap((g) => g.after)).toEqual([]);
    const alone = selectGates({ pkg: "thor" }).map((g) => g.id);
    expect(stacksOf(["thor"], {}).map(ids)).toEqual([alone]);
  });
});

describe("schedule", () => {
  it("skips what a failed gate feeds, runs an always gate, and ends the gates in listed order", async () => {
    const gates = [gate("a", "", ""), gate("b", "", ""), gate("c", "a", ""), gate("d", "c", "")];
    gates.push(gate("e", "d", "", { always: true }));
    const ended: string[] = [];
    const ran: string[] = [];
    let [running, peak] = [0, 0];
    await schedule(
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
  });

  it("runs the gates that share a process one at a time", async () => {
    const small = ["s1", "s2", "s3"].map((id) => gate(id, "", "", { inProcess: true }));
    let running = 0;
    const run = async () => {
      running++;
      await new Promise((resolve) => setTimeout(resolve, 1));
      return --running;
    };
    await schedule(small, 4, run, async (_, { code }) => expect(code).toBe(0));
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

  it.each([
    ["activerecord", "migration.ts", "constructor", "class Migrator {"],
    ["devise", "models/lockable.ts", "sendUnlockInstructions", "class Lockable {"],
    ["devise", "models/lockable.ts", "sendUnlockInstructions", "const ClassMethods = {"],
  ])("reads the body a finding is on first: %s %s %s in %s", async (pkg, ts, name, opens) => {
    const file = `packages/${pkg}/lib/${ts}`;
    const lines = (await readFile(path.join(ROOT_DIR, file), "utf8")).split("\n");
    const from = lines.indexOf(`export ${opens}`);
    const line = lines.findIndex((l, i) => i > from && l.includes(` ${name}(`));
    const at = await locate(`${ts} ${name}`, pkg, 0, opens.split(" ")[1]);
    expect(at).toEqual({ file, line: line + 1 });
  });

  it("points a row that names no file at the package's config", async () => {
    const rows = failure("+ thor  novel: 0 → 50%", "and more");
    expect(await annotations(rows, null)).toEqual([
      "::error file=packages/thor/parity.config.ts,line=14,title=g::+ thor  novel: 0 → 50%25%0Aand more",
    ]);
    const [scoped] = await annotations(failure("+ date  novel: 0 → 1"), "thor");
    expect(scoped).toContain("file=packages/thor/parity.config.ts,");
    expect(await annotations(failure("broken"), null)).toEqual([
      "::error file=parity.config.ts,line=1,title=g::broken",
    ]);
  });
});
