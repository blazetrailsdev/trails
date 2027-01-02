import { describe, expect, it } from "vitest";
import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { parse } from "yaml";

import type { BumpReport } from "../../packages/parity/lib/bump-dry-run/report.js";
import { type SourceDrift, tagVersion } from "./drift.js";
import {
  committedResults,
  type DryRun,
  labelOf,
  planDryRuns,
  renderDryRuns,
  type Result,
} from "./dry-runs.js";
import { readRoot, ROOT } from "./workspace.js";

const drift = (name: string, tags: Partial<Record<"patch" | "minor" | "major", string>>) =>
  ({
    name,
    ref: "v1.0.0",
    available: Object.entries(tags).map(([step, tag]) => ({
      step,
      tag,
      parts: tagVersion(tag)!.parts,
    })),
    held: [],
    reason: null,
  }) as SourceDrift;

const committed = async (file: string) =>
  JSON.parse(await readRoot(`vendor/${file}.json`)) as BumpReport;

const result = (source: string, to: string, report: BumpReport | null): Result => ({
  source,
  from: "v1.0.0",
  to,
  url: `https://example.com/${source}`,
  report,
});
const EMPTY = { date: "2026-12-28", seed: [], gates: [], packages: [] } as unknown as BumpReport;
const MONDAY = Temporal.PlainDate.from("2026-12-28");
const names = (runs: readonly DryRun[]) => runs.map(({ source, to }) => `${source} ${to}`);

describe("planDryRuns", () => {
  const sources = [
    drift("a", { major: "v2.0.0" }),
    drift("b", { patch: "v1.0.1", minor: "v1.1.0" }),
    drift("c", { patch: "v1.0.2" }),
    drift("d", { patch: "v1.0.3" }),
    drift("e", { minor: "v1.2.0" }),
  ];

  it("takes five tags, smallest step first, and leaves the rest waiting", () => {
    const { run, waiting } = planDryRuns(sources, [], MONDAY);
    expect(names(run)).toEqual(["b v1.0.1", "c v1.0.2", "d v1.0.3", "b v1.1.0", "e v1.2.0"]);
    expect(names(waiting)).toEqual(["a v2.0.0"]);
    expect(Object.keys(run[0])).toEqual(["source", "from", "to"]);
  });

  it("skips a tag with a report, and puts one that failed last", () => {
    const plan = planDryRuns(
      sources,
      [result("b", "v1.0.1", null), result("c", "v1.0.2", null), result("c", "v1.0.2", EMPTY)],
      MONDAY,
    );
    expect(names(plan.reported)).toEqual(["c v1.0.2"]);
    expect(names(plan.run)).toEqual(["d v1.0.3", "b v1.1.0", "e v1.2.0", "a v2.0.0", "b v1.0.1"]);
  });

  it("counts this week's earlier runs against the five", () => {
    const ran = ["2026-12-27", "2026-12-28", "2026-12-30"].map((day) => ({
      ...result("z", "v1.0.1", EMPTY),
      ran: day,
    }));
    const thursday = MONDAY.add({ days: 3 });
    expect(planDryRuns(sources, ran, thursday).run).toHaveLength(3);
    expect(planDryRuns(sources, ran, MONDAY.add({ days: 7 })).run).toHaveLength(5);
    expect(planDryRuns(sources, [...ran, ...ran, ...ran], thursday).run).toEqual([]);
  });

  it("runs a tag again once the pin has moved past its report", () => {
    const old = { ...result("a", "v2.0.0", EMPTY), from: "v0.9.0" };
    expect(names(planDryRuns([sources[0]], [old], MONDAY).run)).toEqual(["a v2.0.0"]);
  });
});

describe("labelOf", () => {
  it.each([
    ["solid_cache/bump-ledger/reports/solid_cache-v1.0.9-v1.0.10.2026-12-12", "empty"],
    ["devise-i18n/bump-ledger/reports/devise-i18n-v1.12.1-v1.16.1.2026-12-24", "empty"],
    ["pg/bump-ledger/reports/pg-v1.5.9-v1.6.2.2026-11-22", "one PR"],
    ["thor/bump-ledger/reports/thor-v1.4.0-v1.5.0.2026-12-12", "one PR"],
    ["zeitwerk/bump-ledger/reports/zeitwerk-v2.7.2-v2.7.3.2026-11-22", "one PR"],
    ["nokogiri/bump-ledger/reports/nokogiri-v1.18.3-v1.19.7.2026-11-26", "ledger"],
    ["rails/bump-ledger/reports/rails-v8.0.5.2-v8.1.4.1.2026-12-08", "ledger"],
  ])("%s is %s", async (file, label) => {
    expect(labelOf(await committed(file), 2000)).toBe(label);
  });
});

describe("labelOf's size estimate", () => {
  const red = [{ candidate: "red" }];
  it("counts the seed rows, and is a ledger when no package was measured", () => {
    const report = (over: object) => ({ ...EMPTY, packages: [{}], ...over }) as BumpReport;
    expect(labelOf(report({ gates: red }), 2000)).toBe("one PR");
    expect(labelOf(report({ seed: [{ rows: 180 }] }), 2000)).toBe("one PR");
    expect(labelOf(report({ seed: [{ rows: 181 }] }), 2000)).toBe("ledger");
    expect(labelOf(report({ gates: red, packages: [] }), 2000)).toBe("ledger");
    expect(labelOf(report({ seed: [{ rows: 181 }] }), 2010)).toBe("one PR");
  });
});

describe("renderDryRuns", () => {
  it("shows each report's counts, a failed run's log and a job that left no result", async () => {
    const thor = await committed("thor/bump-ledger/reports/thor-v1.4.0-v1.5.0.2026-12-12");
    const run = [result("a", "v1.0.1", null), result("b", "v1.0.2", null)];
    const text = renderDryRuns(
      { run, waiting: [result("c", "v2.0.0", null)], reported: [result("d", "v1.1.0", thor)] },
      [run[0]],
      "https://example.com/run",
      2000,
    );
    expect(text).toContain(
      "| a | `v1.0.0` | `v1.0.1` | **failed** |  |  | [log](https://example.com/a) |",
    );
    expect(text).toContain(
      "| b | `v1.0.0` | `v1.0.2` | **failed** |  |  | [log](https://example.com/run) |",
    );
    expect(text).toContain(
      "| d | `v1.0.0` | `v1.1.0` | one PR | 6 | 3 | [2026-12-12](https://example.com/d) |",
    );
    expect(text).toMatch(/## Waiting for a dry run[^]*\| c \| `v1\.0\.0` \| `v2\.0\.0` \|/);
  });
});

describe("committedResults", () => {
  it("finds the newest report from the pin to the tag", async () => {
    const mail = { ...drift("mail", { minor: "2.9.0" }), ref: "2.8.1" };
    const [found, ...rest] = await committedResults([mail]);
    expect(rest).toEqual([]);
    const files = await getFs().readdir!(`${ROOT}/vendor/mail/bump-ledger/reports`);
    const newest = files
      .filter((f) => /^mail-2\.8\.1-2\.9\.0\.\d.*json$/.test(f))
      .sort()
      .at(-1)!;
    expect(newest).toContain(found.report!.date);
    expect(found.url.endsWith(`/${newest}`)).toBe(true);
    expect(await committedResults([{ ...mail, ref: "2.8.0" }])).toEqual([]);
  });
});

describe("the upstream drift workflow", () => {
  it("gives a job that runs repository code contents: read and nothing else", async () => {
    const { jobs, permissions } = parse(await readRoot(".github/workflows/upstream-drift.yml")) as {
      permissions: object;
      jobs: Record<string, { permissions: object; steps: { uses?: string }[] }>;
    };
    expect(permissions).toEqual({});
    const checkedOut = Object.entries(jobs).filter(([, { steps }]) =>
      steps.some(({ uses }) => uses?.startsWith("actions/checkout@")),
    );
    expect(checkedOut.map(([name]) => name)).toEqual(["report", "dry-run", "summary"]);
    for (const [, job] of checkedOut) expect(job.permissions).toEqual({ contents: "read" });
  });
});
