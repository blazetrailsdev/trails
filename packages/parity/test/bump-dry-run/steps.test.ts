import { readFile } from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import {
  NOT_EXERCISED,
  offLedgerReds,
  STEPS,
  ATTRIBUTED_ARTIFACTS,
  LEDGERED_STEPS,
  citationPattern,
  commandFailed,
  parseArgs,
  railsComparisonScripts,
  unaccounted,
} from "../../lib/bump-dry-run/steps.js";
import {
  staleArtifactMessage,
  unreadableArtifactMessage,
} from "../../lib/api-compare/gate-regen.js";
import { GATES } from "../../lib/api-compare/post-compare-gates.js";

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

  it("accounts for every gate the post-compare runner runs", () => {
    const scripts = GATES.map(([name]) => `packages/parity/lib/api-compare/${name}`);
    expect(scripts.length).toBeGreaterThan(5);
    expect(unaccounted(scripts)).toEqual([]);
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

describe("commandFailed", () => {
  const findings = [
    "  activerecord/base.ts Base#constructor: @inlinedFrom ActiveRecord::Core#initialize is out of chain order: Rails runs it before ActiveRecord::Persistence#initialize",
    "",
    "inlined-from gate: 1 finding(s). A stale citation is rewritten by `pnpm parity:api:inlined:fix`; every other one is fixed at the tagged member.",
  ].join("\n");

  it("fails a gate's refusal although its exit 1 is accepted", async () => {
    const pairs = path.join(import.meta.dirname, "no-such-pairs.json");
    const unreadable = await unreadableArtifactMessage("inlined-from gate", pairs, {});
    for (const out of [unreadable!, staleArtifactMessage("call-mismatches ratchet", pairs)])
      expect(commandFailed({ code: 1, out }, [0, 1]), out).toBe(true);
  });

  it("passes ordinary findings with an accepted exit 1", () => {
    expect(commandFailed({ code: 1, out: findings }, [0, 1])).toBe(false);
  });

  it("fails an exit outside the accepted ones, and a stack trace with an accepted one", () => {
    expect(commandFailed({ code: 1, out: findings })).toBe(true);
    expect(commandFailed({ code: 2, out: "" }, [0, 1])).toBe(true);
    expect(commandFailed({ code: 1, out: "Error: x\n    at main (a.ts:1:1)" }, [0, 1])).toBe(true);
    expect(commandFailed({ code: 0, out: "" })).toBe(false);
  });
});

describe("citationPattern", () => {
  it("finds a source's tags whether or not its refs start with v", () => {
    const cited = (source: string, tag: string) =>
      new RegExp(citationPattern(source)).exec(`@inlinedFrom A::B#initialize ${tag}:43-47`)?.[0];
    expect(cited("pagy", "pagy/43.8.9/gem/lib/pagy/deprecated.rb")).toMatch(/deprecated\.rb$/);
    expect(cited("rails", "rails/v8.1.4.1/activerecord/lib/a.rb")).toMatch(/lib\/a\.rb$/);
    expect(cited("devise", "devise_invitable/v3.1.0/lib/a.rb")).toBeUndefined();
  });
});

describe("ATTRIBUTED_ARTIFACTS", () => {
  it("holds the artifact of every ledgered gate that reads a mismatch artifact of its own", async () => {
    const lib = path.join(import.meta.dirname, "../../lib/api-compare");
    const read: string[] = [];
    for (const step of STEPS.filter((s) => LEDGERED_STEPS.has(s.name))) {
      const script = step.args.find((arg) => /api-compare\/lint-[\w-]+\.ts$/.test(arg));
      if (script === undefined) continue;
      const text = await readFile(path.join(lib, path.basename(script)), "utf8");
      read.push(...(text.match(/(?<=")[\w-]+-mismatches\.json(?=")/g) ?? []));
    }
    expect(read).toContain("arity-mismatches.json");
    expect(ATTRIBUTED_ARTIFACTS).toEqual(expect.arrayContaining(read));
  });
});

describe("offLedgerReds", () => {
  it("lists a stale tag section's rows under its header (lint-arm-throws, renderStaleTags)", () => {
    const err = [
      "",
      "arm-throw gate: 1 STALE @inventedArm receipt(s).",
      "Each names an arm or call the body no longer adds to Rails'. Delete the tag:",
      "",
      "  - activerecord/relation.ts load: if",
      "",
      "call-mismatches ratchet: 1 STALE @missingRailsCall tag(s) whose call is no longer flagged.",
      "A justification only shrinks, exactly like a baseline entry.",
      "",
      "  - activerecord  core.ts  inspect  inspection_filter",
    ].join("\n");
    const r = offLedgerReds("Missing-throw arm ratchet", "", err);
    expect(r.unaccounted).toEqual([]);
    expect(r.listed.map((l) => l.fix)).toEqual([
      "delete the stale `@inventedArm` tag",
      "delete the stale `@missingRailsCall` tag",
    ]);
    expect(r.listed[0].line).toMatch(/relation\.ts load: if$/);
  });

  it("lists a stale mark with its tighten command, and leaves a GREW mark unaccounted", () => {
    const stale = [
      "",
      "extra-surface ratchet: 1 STALE mark dimension(s) above the current measurement.",
      "Slack above the measurement lets a regression of that size pass. Narrow it:",
      "  pnpm parity:api:extra:tighten",
      "",
      "  - activerecord  total: mark 5 → current 3",
    ].join("\n");
    expect(offLedgerReds("Extra-surface ratchet", "", stale)).toEqual({
      listed: [
        {
          line: "extra-surface ratchet: 1 STALE mark dimension(s) above the current measurement. - activerecord  total: mark 5 → current 3",
          fix: "`pnpm parity:api:extra:tighten`",
        },
      ],
      unaccounted: [],
    });
    const grew = [
      "",
      "extra-surface gate: 1 dimension(s) GREW past the committed mark.",
      "`@noRailsEquivalent <PERMANENT|CONVERGEABLE> <reason>`. Do NOT raise the mark.",
      "  pnpm parity:api:extra --package <pkg> --novel-only",
      "",
      "  + activerecord  total: mark 5 → current 7",
    ].join("\n");
    const r = offLedgerReds("Extra-surface ratchet", "", grew);
    expect(r.listed).toEqual([]);
    expect(r.unaccounted).toContain("+ activerecord  total: mark 5 → current 7");
  });

  it("lists a stale high-water mark and absorbs its rebase note", () => {
    const err = [
      "",
      "call-mismatches unreviewed ratchet: STALE high-water mark — 1 file(s) under x/ claim more.",
      "A mark is a measurement of remaining unreviewed debt:",
      "  pnpm parity:api:calls:tighten a.json",
      "  - a.json  mark 3, only 2 unreviewed",
      "If your branch already ran --tighten, a rebase restored main's copy of the shard.",
    ].join("\n");
    const r = offLedgerReds("Call-mismatches ratchet", "", err);
    expect(r.unaccounted).toEqual([]);
    expect(r.listed.map((l) => l.fix)).toEqual(["`pnpm parity:api:calls:tighten a.json`"]);
  });

  it("lists stale and unmatched ledger rows", () => {
    const err = [
      "",
      "param-name gate: 1 STALE signature ledger row(s): the port's signature now agrees with Rails. Delete each from vendor/<source>/bump-ledger/pairs/<package>.json:",
      "  - activerecord core.rb:inspect",
      "UNMATCHED bump-ledger test row: activerecord a_test.rb x matches no TS test; delete the row",
    ].join("\n");
    const r = offLedgerReds("Parameter-name ratchet", "", err);
    expect(r.unaccounted).toEqual([]);
    expect(r.listed).toHaveLength(2);
  });

  it("surfaces an unrecognized failure beside a listed one (class-paths)", () => {
    const err = [
      'activerecord: walk misses ["a.ts","X"]',
      "Classes paired with a Ruby class but not exported, so no table can name them:",
      "  activerecord lib/y.ts Y",
      "Stale constant tables — run `pnpm parity:class-paths`:",
      "  packages/activerecord/lib/constants.generated.ts",
    ].join("\n");
    const r = offLedgerReds("Class-path table gate", "", err);
    expect(r.listed.map((l) => l.fix)).toEqual(["`pnpm parity:class-paths` (regenerate)"]);
    expect(r.unaccounted).toEqual([
      'activerecord: walk misses ["a.ts","X"]',
      "Classes paired with a Ruby class but not exported, so no table can name them:",
      "activerecord lib/y.ts Y",
    ]);
  });

  it("reads receipt-audit's rows off stdout and drops its stderr total", () => {
    const out = [
      "",
      "Receipts covering nothing (allowed or exempt without the tag): 0",
      "",
      "@missingRailsCall receipts suppressing no flag: 1",
      "  - activerecord  core.ts  inspect  inspection_filter  (stale)",
      "",
      "@missingRailsArgs receipts suppressing no flag: 0",
    ].join("\n");
    const err =
      "\nreceipt-audit: 1 receipt(s) above. Delete a receipt its declaration does not need.";
    expect(offLedgerReds("Receipt audit (activerecord)", out, err)).toEqual({
      listed: [
        {
          line: "@missingRailsCall receipts suppressing no flag: 1 - activerecord  core.ts  inspect  inspection_filter  (stale)",
          fix: "delete the stale `@missingRailsCall` tag",
        },
      ],
      unaccounted: [],
    });
  });

  it("keeps every row whatever its marker (body-pins DRIFT)", () => {
    const err = [
      "",
      "body-pins gate: 1 DRIFTED pin(s) — the vendored Rails body changed.",
      "Re-verify the port against the new upstream body, then re-pin:",
      "  tsx packages/parity/lib/api-compare/body-pins.ts --pin <ruby-file>",
      "",
      "  ~ activerecord  core.rb:inspect  pinned a → current b",
    ].join("\n");
    expect(offLedgerReds("Body-pins gate", "", err).unaccounted).toContain(
      "~ activerecord  core.rb:inspect  pinned a → current b",
    );
  });

  it("lists a visibility flip and an unbacked tag apart, with no unaccounted file line", () => {
    const out = [
      "",
      "/repo/packages/activerecord/lib/core.ts",
      "  12:3  error  `inspect` is private in Rails: tag it @internal  blazetrails/rails-private-jsdoc",
      "  20:3  error  `x` carries @internal but Rails does not back it  blazetrails/unbacked-internal-needs-receipt",
      "",
      "✖ 2 problems (2 errors, 0 warnings)",
    ].join("\n");
    const r = offLedgerReds("Rails-private JSDoc lint", out, "");
    expect(r.listed.map((l) => l.fix)).toEqual([
      "visibility flip on an unchanged body: `pnpm lint --fix` adds the `@internal` tag",
      "add a `@noRailsEquivalent` receipt, or delete the `@internal` tag",
    ]);
    expect(r.unaccounted).toEqual([]);
  });

  it("reads the test-compare report off stdout only for its failure lines", () => {
    const out =
      "activerecord  base_test.rb → base.test.ts  12/14\n  missing: test_find (finder_test.rb)";
    const err = "STALE assertion receipt: activerecord finder_test.rb test_gone";
    expect(offLedgerReds("Test comparison", out, err)).toEqual({
      listed: [
        {
          line: "STALE assertion receipt: activerecord finder_test.rb test_gone",
          fix: "delete the receipt row in `packages/<pkg>/parity/assertion-receipts.ts`",
        },
      ],
      unaccounted: [],
    });
  });

  it("a one-line listed section does not absorb the failure after it", () => {
    expect(
      offLedgerReds("Test comparison", "", "STALE assertion receipt: x\nTypeError: boom"),
    ).toEqual({
      listed: [
        {
          line: "STALE assertion receipt: x",
          fix: "delete the receipt row in `packages/<pkg>/parity/assertion-receipts.ts`",
        },
      ],
      unaccounted: ["TypeError: boom"],
    });
  });

  it("a red with no failure section is unaccounted", () => {
    expect(offLedgerReds("Body-pins gate", "TypeError: boom", "").unaccounted).toEqual([
      "Body-pins gate: red with no failure section in its log",
    ]);
  });
});
