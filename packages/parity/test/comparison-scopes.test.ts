import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkKnown, disagreements, judge, unitsOf, verdictsIn } from "../lib/comparison-scopes.js";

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

  it("reports a whole row that names no unit only when every unit ran and none has it", async () => {
    const whole = { "body-pins": "  ~ stale" };
    const passed = { "body-pins": "" };
    expect(await compared(whole, { mail: whole })).toMatchObject({ found: [], uncompared: [] });
    expect((await compared(whole, { mail: passed, date: whole })).found).toEqual([]);
    expect((await compared(whole, { mail: passed, date: passed })).found).toEqual([
      { unit: "any-unit", gate: "body-pins", side: "whole", row: "~ stale" },
    ]);
    expect(await compared(whole, { mail: passed })).toMatchObject({
      found: [],
      uncompared: ["body-pins: ~ stale"],
    });
  });

  it("reports nothing for a unit nobody asked for", async () => {
    const whole = { params: "  + date total: mark 1 → current 2" };
    expect(await compared(whole, { mail: { params: "" } })).toMatchObject({
      found: [],
      uncompared: [],
    });
  });

  it("agrees on a row that names each run's own output directory", async () => {
    const row = (name: string) => `Error: missing ${path.join(root, name, "api-compare/x.json")}`;
    const { found } = await compared({ params: row("whole") }, { mail: { params: row("mail") } });
    expect(found).toEqual([]);
  });

  it("reports a failure with no output", async () => {
    expect((await compared({ params: "" }, { mail: { params: "\n" } })).found).toEqual([
      { unit: "mail", gate: "params", side: "scoped", row: "no output" },
    ]);
  });

  it("compares the gate that failed, and names once what it skipped", async () => {
    const row = "  - mail x.rb";
    const skipped = { params: { skipped: "compare" }, blocks: { skipped: "compare" } };
    const passed = { compare: "", params: "", blocks: "" };
    const mail = { compare: row, ...skipped };
    const whole = { compare: row, ...skipped };
    expect(
      await compared(whole, { mail, date: { ...passed, params: "  + date total: 1" } }),
    ).toMatchObject({
      found: [],
      uncompared: ["params, blocks: skipped by the whole run, a gate before it failed"],
    });
    expect(await compared(passed, { mail, date: passed })).toMatchObject({
      found: [{ unit: "mail", gate: "compare", side: "scoped", row: row.trim() }],
      uncompared: ["params, blocks: skipped by the mail run, a gate before it failed"],
    });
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
  const known = (row: string) => ({
    "mail/params": [{ side: "scoped", row, receipt: "CONVERGEABLE some-story" }],
  });

  it("passes a disagreement that is listed with its story", () => {
    expect(judge(found, known("+ r"), new Set(["mail"]), new Set())).toEqual({
      unknown: [],
      stale: [],
    });
    expect(judge(found, {}, new Set(["mail"]), new Set()).unknown).toEqual(found);
  });

  it("fails a listed row that no longer disagrees, of a unit that ran", () => {
    expect(judge([], known("+ r"), new Set(["mail"]), new Set()).stale).toEqual([
      "mail/params: scoped only: + r",
    ]);
    expect(judge([], known("+ r"), new Set(["date"]), new Set()).stale).toEqual([]);
  });

  it("keeps a listed row whose gate one run skipped, or never reached", async () => {
    const skip = { params: { skipped: "compare" } };
    const listed = known("+ r");
    const judged = async (whole: Gates, mail: Gates) => {
      const { found: rows, skipped } = await compared(whole, { mail });
      return judge(rows, listed, new Set(["mail"]), skipped);
    };
    const none = { unknown: [], stale: [] };
    expect(await judged(skip, { params: "" })).toEqual(none);
    expect(await judged({ params: "" }, skip)).toEqual(none);
    expect((await judged({ params: "" }, { params: "" })).stale).toHaveLength(1);

    await writeFile(path.join(root, "comparison.log"), "no current build\n");
    const crashed = new Map([["mail", await verdictsIn(root, "mail")]]);
    const run = await disagreements(await ran("whole", { params: "" }), crashed, SCOPABLE);
    expect(judge(run.found, listed, new Set(["mail"]), run.skipped).stale).toEqual([]);
  });
});

describe("checkKnown", () => {
  const rows = (receipt: string) => [{ side: "scoped", row: "+ r", receipt }];
  const listed = rows("CONVERGEABLE some-story");

  it("refuses a key whose unit no run compares, and a row with no story", () => {
    const known = { "mail/params": listed, "any-unit/body-pins": listed };
    expect(() => checkKnown(known, ["mail"])).not.toThrow();
    expect(() => checkKnown({ "mial/params": listed }, ["mail"])).toThrow("no compared unit mial");
    expect(() => checkKnown({ "mail/params": rows("later") }, ["mail"])).toThrow("CONVERGEABLE");
  });
});
