import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { disagreements, judge, unitsOf, verdictsIn } from "../lib/comparison-scopes.js";

type Gates = Record<string, string | { skipped: string }>;

const FAILED = " (exit 1) in 0.1s";
const SCOPABLE = new Set(["mail", "date"]);

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "comparison-scopes-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function ran(name: string, gates: Gates): Promise<ReturnType<typeof verdictsIn>> {
  const dir = path.join(root, name, "comparison/gates");
  await mkdir(dir, { recursive: true });
  const ids = Object.keys(gates);
  await writeFile(path.join(dir, "spec.json"), JSON.stringify(ids.map((id) => ({ id }))));
  for (const [id, log] of Object.entries(gates)) {
    const status = typeof log === "string" ? { code: log === "" ? 0 : 1 } : { code: 1, ...log };
    await writeFile(path.join(dir, `${id}.status`), JSON.stringify(status));
    if (typeof log === "string") await writeFile(path.join(dir, `${id}.log`), log);
  }
  return verdictsIn(path.join(root, name), name === "whole" ? null : name);
}

async function compared(whole: Gates, scoped: Record<string, Gates>) {
  const runs = new Map<string, Awaited<ReturnType<typeof ran>>>();
  for (const [unit, gates] of Object.entries(scoped)) runs.set(unit, await ran(unit, gates));
  return disagreements(await ran("whole", whole), runs, SCOPABLE);
}

describe("disagreements", () => {
  it("reports a row only the scoped run has, by its gate and unit", async () => {
    const row = "  + mail total: mark 1 → current 2";
    const { found } = await compared(
      { params: "" },
      { mail: { params: row }, date: { params: "" } },
    );
    expect(found).toEqual([{ unit: "mail", gate: "params", side: "scoped", row: row.trim() }]);
  });

  it("reports a row only the whole run has, in the unit the row is about", async () => {
    const log = "  + mail total: mark 1 → current 2\n  + date total: mark 1 → current 2";
    const { found } = await compared(
      { params: log },
      { mail: { params: "" }, date: { params: log.split("\n")[1] } },
    );
    expect(found).toEqual([
      { unit: "mail", gate: "params", side: "whole", row: "+ mail total: mark 1 → current 2" },
    ]);
  });

  it("reports a whole row that names no unit when no scoped run has it", async () => {
    const whole = { "body-pins": "  ~ stale" };
    expect((await compared(whole, { mail: { "body-pins": "  ~ stale" } })).found).toEqual([]);
    expect((await compared(whole, { mail: { "body-pins": "" } })).found).toEqual([
      { unit: "any-unit", gate: "body-pins", side: "whole", row: "~ stale" },
    ]);
  });

  it("reports nothing for a unit nobody asked for", async () => {
    const whole = { params: "  + date total: mark 1 → current 2" };
    expect(await compared(whole, { mail: { params: "" } })).toEqual({ found: [], uncompared: [] });
  });

  it("agrees on a row that names each run's own output directory", async () => {
    const row = (name: string) => `Error: missing ${path.join(root, name, "api-compare/x.json")}`;
    const { found } = await compared({ params: row("whole") }, { mail: { params: row("mail") } });
    expect(found).toEqual([]);
  });

  it("reports a gate one run skipped and the other ran, and a failure with no output", async () => {
    const skipped = { params: { skipped: "compare" } };
    expect((await compared({ params: "" }, { mail: skipped })).found).toHaveLength(1);
    expect((await compared(skipped, { mail: { params: "" } })).found).toHaveLength(1);
    expect((await compared(skipped, { mail: skipped })).found).toEqual([]);
    expect((await compared({ params: "" }, { mail: { params: "\n" } })).found).toEqual([
      { unit: "mail", gate: "params", side: "scoped", row: "no output" },
    ]);
  });

  it("reports a post-compare script that failed where the whole run skipped them", async () => {
    const log = `--- x.ts ---\n  - mail y.rb\nx.ts: FAILED${FAILED}\n`;
    const whole = { "post-compare": { skipped: "compare" } };
    expect((await compared(whole, { mail: { "post-compare": log } })).found).toEqual([
      {
        unit: "mail",
        gate: "post-compare",
        side: "scoped",
        row: "ran; the whole gate did not",
      },
    ]);
  });

  it("names, and does not compare, what no scoped run judges", async () => {
    const script = "lint-naming-shape.ts";
    const whole = {
      "bump-ledger": "  - mail x.rb",
      "post-compare": `--- ${script} ---\n  - mail y.rb\n${script}: FAILED${FAILED}\n`,
      params: "  + website total: mark 1 → current 2\n  + ruby-compat total: mark 0 → current 1",
    };
    const passed = { "post-compare": "", params: "" };
    const { found, uncompared } = await compared(whole, { mail: passed, date: passed });
    expect(uncompared).toEqual(
      expect.arrayContaining([
        "bump-ledger: - mail x.rb",
        `post-compare/${script}: - mail y.rb`,
        "params: + ruby-compat total: mark 0 → current 1",
      ]),
    );
    expect(found.filter((d) => d.gate !== "params")).toEqual([]);
  });
});

describe("verdictsIn", () => {
  it("fails a scoped run that ended before any gate, and refuses such a whole one", async () => {
    await writeFile(path.join(root, "comparison.log"), "no current build\n");
    const mail = await verdictsIn(root, "mail");
    const { found } = await disagreements(
      await ran("whole", { params: "" }),
      new Map([["mail", mail]]),
      SCOPABLE,
    );
    expect(found.map((d) => `${d.unit}/${d.gate}: ${d.row}`)).toEqual([
      "mail/comparison: no gate ran",
      "mail/comparison: no current build",
    ]);
    await expect(verdictsIn(root, null)).rejects.toThrow("no current build");
  });
});

describe("unitsOf", () => {
  it("takes the unit a row opens with, else the one that holds its file", async () => {
    expect(await unitsOf("- mail foo.rb#bar")).toEqual(["mail"]);
    expect(await unitsOf("packages/mail/lib/mail.ts:3:1 error x")).toEqual(["mail"]);
    expect(await unitsOf("~ stale")).toEqual([]);
  });
});

describe("judge", () => {
  const found = [{ unit: "mail", gate: "params", side: "scoped", row: "+ r" }] as const;
  const known = (row: string, receipt = "CONVERGEABLE some-story") => ({
    "mail/params": [{ side: "scoped", row, receipt }],
  });

  it("passes a disagreement that is listed with its story", () => {
    expect(judge(found, known("+ r"), new Set(["mail"]))).toEqual({ unknown: [], stale: [] });
    expect(judge(found, {}, new Set(["mail"])).unknown).toEqual(found);
  });

  it("fails a listed row that no longer disagrees, of a unit that ran", () => {
    expect(judge([], known("+ r"), new Set(["mail"])).stale).toEqual([
      "mail/params: scoped only: + r",
    ]);
    expect(judge([], known("+ r"), new Set(["date"])).stale).toEqual([]);
  });

  it("refuses a row with no story", () => {
    expect(() => judge(found, known("+ r", "later"), new Set(["mail"]))).toThrow("CONVERGEABLE");
  });
});
