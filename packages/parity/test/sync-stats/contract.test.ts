import { readFile } from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";

import { parseBumpReport } from "../../lib/sync-stats/parse-bump-history.js";
import { contractValues } from "./fixtures/logs/contract-values.js";
import { CONTRACT_FIXTURES } from "./fixtures/logs/index.js";
import loofahReport from "./fixtures/bump-reports/loofah-v2.24.0-v2.25.3.2026-11-23.expected.js";

const FIXTURES = path.join(import.meta.dirname, "fixtures");

describe("stats sync contract: CI job logs", () => {
  for (const [name, expected] of Object.entries(CONTRACT_FIXTURES)) {
    it(`extracts every value from ${name}.log`, async () => {
      const log = await readFile(path.join(FIXTURES, "logs", `${name}.log`), "utf-8");
      expect(Buffer.byteLength(log)).toBeLessThan(200 * 1024);
      expect(contractValues(log)).toEqual(expected);
    });
  }
});

describe("stats sync contract: bump reports", () => {
  it("parses a committed dry-run report", async () => {
    const text = await readFile(
      path.join(FIXTURES, "bump-reports", "loofah-v2.24.0-v2.25.3.2026-11-23.json"),
      "utf-8",
    );
    const report = parseBumpReport(text)!;
    const { gates, ...rest } = report;
    expect({
      ...rest,
      gates: gates.map(({ gate, active, candidate, ledgered }) => ({
        gate,
        active,
        candidate,
        ledgered,
      })),
    }).toEqual(loofahReport);
  });
});
