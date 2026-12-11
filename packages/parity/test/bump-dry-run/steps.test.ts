import { readFile } from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import {
  FLIP_FIXES,
  LEDGERED_STEPS,
  NOT_EXERCISED,
  offLedgerReds,
  STEPS,
  parseArgs,
  railsComparisonScripts,
  unaccounted,
} from "../../lib/bump-dry-run/steps.js";

const CI_YML = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../.github/workflows/ci.yml",
);

describe("bump dry-run steps", () => {
  it("accounts for every script ci.yml's rails-comparison job names", async () => {
    const scripts = railsComparisonScripts(await readFile(CI_YML, "utf8"));
    expect(scripts.length).toBeGreaterThan(30);
    expect(unaccounted(scripts)).toEqual([]);
  });

  it("reads every path argument of a vitest run command under one spelling", () => {
    const job = (cmd: string) =>
      `\n  rails-comparison:\n    steps:\n      - run: ${cmd}\n  rails-comparison-scoped:\n`;
    const a = railsComparisonScripts(
      job("pnpm vitest run scripts/a-b packages/parity/test/c.test.ts"),
    );
    const b = railsComparisonScripts(
      job("pnpm vitest run packages/parity/test/c.test.ts scripts/a-b"),
    );
    expect(a).toEqual(["packages/parity/test/c.test.ts", "scripts/a-b"]);
    expect(b).toEqual(a);
  });

  it("names no step both run and not exercised", () => {
    const run = new Set(STEPS.map((s) => s.name));
    expect(NOT_EXERCISED.filter((s) => run.has(s.name))).toEqual([]);
  });

  it("reads --source and --ref only as flag values", () => {
    expect(parseArgs(["--source", "rails", "--ref", "v8.0.5.2"])).toEqual({
      source: "rails",
      ref: "v8.0.5.2",
    });
    expect(parseArgs(["rails", "--ref", "v8.0.5.2"])).toEqual({
      source: undefined,
      ref: "v8.0.5.2",
    });
    expect(parseArgs(["--source", "--ref", "v8.0.5.2"])).toEqual({
      source: undefined,
      ref: "v8.0.5.2",
    });
    expect(parseArgs(["--source", "rails", "--ref"])).toEqual({ source: "rails", ref: undefined });
  });

  it("finds a script ci.yml names that no list accounts for", () => {
    expect(
      unaccounted(["packages/parity/lib/api-compare/lint-body-pins.ts", "scripts/new-gate.ts"]),
    ).toEqual(["scripts/new-gate.ts"]);
  });
});

describe("offLedgerReds", () => {
  it("names only ledgered steps", () => {
    for (const f of FLIP_FIXES) expect(LEDGERED_STEPS.has(f.step)).toBe(true);
  });

  it("lists a visibility flip on an unchanged body with its fix", () => {
    const { listed, unaccounted } = offLedgerReds(
      "Rails-private JSDoc lint",
      "packages/activerecord/lib/core.ts\n  12:3  error  missing @internal  blazetrails/rails-private-jsdoc\n",
    );
    expect(unaccounted).toEqual(["packages/activerecord/lib/core.ts"]);
    expect(listed).toHaveLength(1);
    expect(listed[0].fix).toMatch(/lint --fix/);
  });

  it("lists an assertion receipt on a removed test", () => {
    const r = offLedgerReds(
      "Assertion-mismatch ratchet",
      "activerecord base_test.rb: receipt names a removed test",
    );
    expect(r.unaccounted).toEqual([]);
    expect(r.listed[0].fix).toMatch(/assertion-receipts\.ts/);
  });

  it("tells a red nothing accounts for apart from a listed fix", () => {
    expect(offLedgerReds("Exports ratchet", "lib/x.ts: 3 new unexported").unaccounted).toEqual([
      "lib/x.ts: 3 new unexported",
    ]);
    expect(offLedgerReds("Body-pins gate", "FAILED").unaccounted).toEqual([
      "Body-pins gate: red with no row in its log",
    ]);
  });
});
