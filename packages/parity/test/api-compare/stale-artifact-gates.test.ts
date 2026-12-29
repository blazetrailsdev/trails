import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "crypto";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import type { InlinedFrom } from "@blazetrails/parity/types";
import { rubyApiInputs } from "../../lib/api-compare/build-freshness.js";
import { CITATION_FIX } from "../../lib/bump-dry-run/steps.js";

const root = vi.hoisted(() => ({ dir: "" }));
vi.mock("../../lib/api-compare/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/config.js")>()),
  get OUTPUT_DIR() {
    return path.join(root.dir, "output");
  },
  apiComparePackageRoots: () => [
    {
      dir: "activerecord",
      srcDir: path.join(root.dir, "lib"),
      distDir: path.join(root.dir, "dist"),
      configPath: path.join(root.dir, "tsconfig.json"),
    },
  ],
  packageSrcDir: () => path.join(root.dir, "lib"),
}));

const GATES: Record<string, { file: string; argv?: string[]; inputs: string[]; command: string }> =
  {
    "inlined-from gate": {
      file: "lint-inlined-from",
      inputs: ["inlined-from-pairs.json", "ts-api.json", "rails-api.json"],
      command: "pnpm parity:api --calls",
    },
    "returns-block gate": {
      file: "report-void-returns",
      argv: ["--gate"],
      inputs: ["call-skeletons.json", "ts-api.json", "rails-api.json"],
      command: "pnpm parity:api --calls",
    },
    "body-pins gate": {
      file: "lint-body-pins",
      inputs: ["body-hashes.json", "rails-api.json"],
      command: "pnpm parity:api",
    },
    "receipt-audit": {
      file: "receipt-audit",
      argv: ["--gate"],
      inputs: ["rails-api.json", "ts-api.json", "call-mismatches.json", "call-arg-mismatches.json"],
      command: "pnpm parity:api --calls",
    },
    "bump-ledger gate": {
      file: "lint-bump-ledger",
      inputs: ["body-hashes.json"],
      command: "pnpm parity:api",
    },
    "dependency lint": {
      file: "lint-deps",
      inputs: ["rails-api.json"],
      command: "pnpm parity:api:deps",
    },
  };

const output = (name: string) => path.join(root.dir, "output", name);
const source = () => path.join(root.dir, "lib/base.ts");
const EMPTY = { packages: {}, hashes: [], pairs: [], mismatches: [] };
const errors: string[] = [];

async function write(name: string, value: unknown = EMPTY): Promise<void> {
  const hash = createHash("sha256");
  for (const input of rubyApiInputs()) hash.update(await fs.readFile(input));
  const inputsHash = hash.digest("hex").slice(0, 16);
  await fs.writeFile(output(name), JSON.stringify({ inputsHash, ...(value as object) }));
}

async function run(file: string, argv: string[] = []): Promise<unknown> {
  errors.length = 0;
  const { main } = await import(`../../lib/api-compare/${file}.ts`);
  const before = process.exitCode;
  process.exitCode = undefined;
  try {
    return (await main(argv)) ?? process.exitCode;
  } catch (error) {
    return (error as { exit?: unknown }).exit;
  } finally {
    process.exitCode = before;
  }
}

beforeEach(async () => {
  root.dir = await fs.mkdtemp(path.join(os.tmpdir(), "stale-artifact-gates-"));
  await Promise.all(["output", "lib"].map((d) => fs.mkdir(path.join(root.dir, d))));
  await fs.writeFile(source(), "export class Base {}\n");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation((...args) => void errors.push(args.join(" ")));
  vi.spyOn(process, "exit").mockImplementation((exit) => {
    throw Object.assign(new Error("exit"), { exit });
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await fs.rm(root.dir, { recursive: true, force: true });
});

describe("a gate that regenerates nothing", { timeout: 60_000 }, () => {
  for (const [gate, { file, argv, inputs, command }] of Object.entries(GATES)) {
    it(`${gate} refuses a missing or a stale input`, async () => {
      for (const input of inputs) {
        for (const other of new Set(["rails-api.json", "ts-api.json", ...inputs]))
          await write(other);
        await fs.rm(output(input));
        expect(await run(file, argv), input).toBe(1);
        expect(errors.join("\n")).toMatch(
          new RegExp(`${gate}: REFUSING to gate — .*/${input} is missing`),
        );
        expect(errors.join("\n")).toContain(command);

        await write(input);
        if (input === "rails-api.json")
          await fs.writeFile(output(input), JSON.stringify({ inputsHash: "0", ...EMPTY }));
        else await fs.utimes(output(input), new Date(0), new Date(0));
        expect(await run(file, argv), input).toBe(1);
        expect(errors.join("\n")).toContain(`${gate}: REFUSING to gate`);
        expect(errors.join("\n")).toContain(command);

        vi.stubEnv("API_COMPARE_ALLOW_STALE_BUILD", "1");
        await run(file, argv);
        expect(errors.join("\n")).not.toContain("REFUSING to gate");
        vi.unstubAllEnvs();
      }
    });
  }

  it("receipt-audit fails on an input it cannot parse", async () => {
    const { file, argv, inputs } = GATES["receipt-audit"];
    await write("rails-api.json");
    for (const input of inputs.slice(1)) {
      for (const other of inputs.slice(1))
        await (other === input ? fs.writeFile(output(other), "{") : write(other));
      expect(await run(file, argv), input).toBe(1);
      expect(errors.join("\n")).toContain("Missing manifests");
    }
  });

  async function writeStaleCitation(): Promise<string> {
    const file = "activerecord/lib/active_record/core.rb";
    const body = { name: "initialize", visibility: "public", params: [], calls: [] };
    const entity = { includes: [], extends: [], instanceMethods: [], classMethods: [] };
    const tag: InlinedFrom = {
      module: "ActiveRecord::Core",
      hook: "initialize",
      source: "rails",
      version: "v8.1.4.1",
      file,
      firstLine: 1,
      lastLine: 2,
    };
    const cited = `@inlinedFrom ActiveRecord::Core#initialize rails/v8.1.4.1/${file}`;
    await fs.writeFile(source(), `/** ${cited}:1-2 */\n`);
    await write("rails-api.json", {
      packages: {
        activerecord: {
          classes: {
            "ActiveRecord::Base": { ...entity, file: "base.rb", includes: ["ActiveRecord::Core"] },
          },
          modules: {
            "ActiveRecord::Core": {
              ...entity,
              file: "core.rb",
              instanceMethods: [
                { ...body, vendorFile: `rails/v8.1.4.1/${file}`, line: 3, endLine: 9 },
              ],
            },
          },
        },
      },
    });
    await write("ts-api.json", {
      packages: {
        activerecord: {
          classes: {
            "base.ts:Base": {
              ...entity,
              name: "Base",
              file: "base.ts",
              instanceMethods: [{ ...body, name: "constructor", inlinedFrom: [tag] }],
            },
          },
          modules: {},
        },
      },
    });
    await fs.writeFile(output("inlined-from-pairs.json"), "[]");
    return cited;
  }

  it("inlined-from gate passes right after --fix has rewritten a source", async () => {
    const cited = await writeStaleCitation();

    expect(await run("lint-inlined-from")).toBe(1);
    expect(errors.join("\n")).toContain("citation is stale");

    vi.stubEnv("API_COMPARE_ALLOW_STALE_BUILD", "1");
    await fs.utimes(output("ts-api.json"), new Date(0), new Date(0));
    const before = await fs.readFile(output("ts-api.json"), "utf8");
    expect(await run("lint-inlined-from", ["--fix"])).toBe(0);
    vi.unstubAllEnvs();
    expect(await fs.readFile(output("ts-api.json"), "utf8")).toBe(before);
    expect(await run("lint-inlined-from")).toBe(1);
    expect(errors.join("\n")).toContain("REFUSING to gate");

    await fs.writeFile(source(), `/** ${cited}:1-2 */\n`);
    await fs.writeFile(output("ts-api.json"), before);
    await fs.writeFile(output("inlined-from-pairs.json"), "[]");
    expect(await run("lint-inlined-from", ["--fix"])).toBe(0);
    expect(await fs.readFile(source(), "utf8")).toBe(`/** ${cited}:3-9 */\n`);
    expect(await run("lint-inlined-from")).toBe(0);
    expect(errors).toEqual([]);
  });

  it("inlined-from gate --fix reads pairs older than the manifests only as the dry run's citation fix", async () => {
    const cited = await writeStaleCitation();
    await fs.utimes(output("inlined-from-pairs.json"), new Date(0), new Date(0));
    expect(await run("lint-inlined-from", ["--fix"])).toBe(1);
    expect(errors.join("\n")).toContain("inlined-from-pairs.json predates");
    for (const [name, value] of Object.entries(CITATION_FIX.env)) vi.stubEnv(name, value);
    expect(await run("lint-inlined-from", CITATION_FIX.args.slice(-1))).toBe(0);
    expect(await fs.readFile(source(), "utf8")).toBe(`/** ${cited}:3-9 */\n`);
  });
});
