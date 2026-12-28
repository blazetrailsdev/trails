import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import type { PackageMark } from "../../lib/api-compare/param-name-mark.js";

const state = vi.hoisted(() => ({
  dir: "",
  marks: {},
  written: null as { marks: unknown; governed: unknown } | null,
  ledgered: "",
}));
vi.mock("../../lib/api-compare/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/config.js")>()),
  get OUTPUT_DIR() {
    return state.dir;
  },
}));
vi.mock("../../lib/api-compare/baseline-json.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/baseline-json.js")>()),
  readPackageMarks: async () => state.marks,
  writePackageMarks: async (_gate: string, marks: unknown, _config: unknown, governed: unknown) => {
    state.written = { marks, governed };
  },
}));
vi.mock("../../lib/api-compare/bump-ledger.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/bump-ledger.js")>()),
  loadLedgerScope: async () => ({
    signaturePair: (row: { rubyName: string }) => row.rubyName === state.ledgered,
  }),
}));

const { PACKAGES } = await import("../../lib/api-compare/config.js");
const { main } = await import("../../lib/api-compare/lint-arity.js");
const { main: predicates } = await import("../../lib/api-compare/lint-predicate-kinds.js");
const { main: returns } = await import("../../lib/api-compare/report-void-returns.js");

const row = (rubyName: string, rubyFile = "a.rb", pkg = "rack") => ({
  package: pkg,
  rubyFile,
  rubyName,
  tsFile: "a.ts",
  tsName: rubyName,
  rubySig: "(a, b)",
  tsSig: "(a)",
});
const mark = (byFile: Record<string, number>): PackageMark => ({
  total: Object.values(byFile).reduce((n, count) => n + count, 0),
  byFile,
});

let out: string[];
const run = async (
  mismatches: ReturnType<typeof row>[],
  argv: string[] = [],
  packages: readonly string[] = PACKAGES,
) => {
  const file = path.join(state.dir, "arity-mismatches.json");
  await fs.writeFile(file, JSON.stringify({ packages, mismatches }));
  const code = await main(argv);
  return { code, output: out.join("\n") };
};

beforeEach(async () => {
  state.dir = await fs.mkdtemp(path.join(os.tmpdir(), "arity-mark-"));
  state.marks = { rack: mark({ "a.rb": 1 }) };
  state.written = null;
  state.ledgered = "";
  out = [];
  vi.stubEnv("API_COMPARE_ALLOW_STALE_BUILD", "1");
  for (const method of ["log", "error"] as const)
    vi.spyOn(console, method).mockImplementation((line: string) => void out.push(line));
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await fs.rm(state.dir, { recursive: true, force: true });
});

describe("the arity gate", () => {
  it("passes on the mark, in no line shaped like a compare summary", async () => {
    const { code, output } = await run([row("call")]);
    expect(code, output).toBe(0);
    expect(output).not.toMatch(/arity: \d/);
  });

  it("fails above the mark and names the mismatches of the file that grew", async () => {
    const { code, output } = await run([row("call"), row("each")]);
    expect(code).toBe(1);
    expect(output).toContain("+ rack  a.rb: mark 1 → current 2");
    expect(output).toContain("each(a, b) → a.ts each(a)");
  });

  it("fails on a mismatch that moved to another file under an unmoved total", async () => {
    const { code, output } = await run([row("call", "b.rb")]);
    expect(code).toBe(1);
    expect(output).toContain("+ rack  b.rb: mark 0 → current 1");
  });

  it("holds a package with no mark to zero", async () => {
    const { code, output } = await run([row("call"), row("sum", "a.rb", "arel")]);
    expect(code).toBe(1);
    expect(output).toContain("+ arel  total: mark 0 → current 1");
  });

  it("fails on a mark above the measurement, naming the command that narrows it", async () => {
    const { code, output } = await run([]);
    expect(code).toBe(1);
    expect(output).toContain("pnpm parity:api:arity:tighten");
  });

  it("neither counts a ledgered pair as growth nor calls its mark stale", async () => {
    state.ledgered = "each";
    expect((await run([row("call"), row("each")])).code).toBe(0);
    state.ledgered = "call";
    expect((await run([row("call")])).code).toBe(0);
  });

  it.each([[[]], [["--tighten"]]])("refuses a --package artifact with %j", async (argv) => {
    const { code, output } = await run([row("call")], argv, ["rack"]);
    expect(code).toBe(1);
    expect(output).toContain("package(s) not measured");
    expect(state.written).toBeNull();
  });

  it("gates one package on its own artifact, and refuses a wider one", async () => {
    expect((await run([row("call")], ["--package", "rack"], ["rack"])).code).toBe(0);
    const wide = await run([row("call")], ["--package", "rack"]);
    expect(wide.code).toBe(1);
    expect(wide.output).toContain("scoped to rack");
  });

  it("--tighten narrows, retires a package at zero, and writes nothing past the mark", async () => {
    state.marks = { rack: mark({ "a.rb": 2, "b.rb": 1 }), arel: mark({ "a.rb": 1 }) };
    expect((await run([row("call")], ["--tighten"])).code).toBe(0);
    expect(state.written).toEqual({ marks: { rack: mark({ "a.rb": 1 }) }, governed: PACKAGES });
    state.written = null;
    expect((await run([row("call", "c.rb")], ["--tighten"])).code).toBe(1);
    expect(state.written).toBeNull();
  });
});

describe.each([
  ["parity:api:predicates:tighten", () => predicates([])],
  ["parity:api:returns --gate --tighten", () => returns(["--gate"])],
] as const)("the count gate narrowed by %s", (command, gate) => {
  it("fails on a mark above the count, naming the command", async () => {
    const artifacts = {
      "api-comparison": { results: [{ package: "rack", predicateKindMismatches: [] }] },
      "call-skeletons": { packages: ["rack"], skeletons: [] },
      "ts-api": { packages: {} },
      "rails-api": { packages: {} },
    };
    for (const [name, body] of Object.entries(artifacts))
      await fs.writeFile(path.join(state.dir, `${name}.json`), JSON.stringify(body));
    state.marks = { rack: 0 };
    expect(await gate()).toBe(0);
    state.marks = { rack: 1 };
    expect(await gate()).toBe(1);
    expect(out.join("\n")).toContain(command);
  });
});
