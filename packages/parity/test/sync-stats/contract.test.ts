import { createHash } from "crypto";
import { readFile, readdir } from "fs/promises";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { parseBumpReport } from "../../lib/sync-stats/parse-bump-history.js";
import { classifyCompareStep } from "../../lib/sync-stats/trailmap/classify-compare-step.js";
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
    expect(parseBumpReport(text)).toEqual(loofahReport);
  });
});

describe("stats sync contract: the parsers trailmap runs", () => {
  const dir = path.join(import.meta.dirname, "../../lib/sync-stats/trailmap");

  it("holds each file as trailmap's recorded commit has it", async () => {
    const { commit, sha256 } = JSON.parse(await readFile(path.join(dir, "source.json"), "utf-8"));
    expect(commit).toMatch(/^[0-9a-f]{40}$/);
    const files = (await readdir(dir)).filter((file) => file !== "source.json").sort();
    const hashes = await Promise.all(
      files.map(async (file) => [
        file,
        createHash("sha256")
          .update(await readFile(path.join(dir, file)))
          .digest("hex"),
      ]),
    );
    expect(Object.fromEntries(hashes)).toEqual(sha256);
  });
});

interface Step {
  name?: string;
  run?: string;
  uses?: string;
  with?: Record<string, string>;
}

interface Job {
  name: string;
  steps: Step[];
}

/** The step's `##[group]Run` line, which is all of its command the classifier sees. */
const header = ({ run, uses }: Step) => (run ?? uses ?? "").trim().split("\n")[0];

const classified = ({ steps }: Job) =>
  steps.map((step) => classifyCompareStep(header(step))).filter((name) => name !== null);

/** What trailmap's `lib/stats-sync/sync.ts` needs of the job, and `job` does not give it. */
function missingFromFeed(job: Job): string[] {
  const SUMMARY = "packages/parity/lib/output/package-summary.json";
  const names = classified(job);
  const upload = job.steps.find((step) => step.with?.name === "parity-outputs-${{ github.sha }}");
  const staged = job.steps.some((step) =>
    step.run?.includes(`cp ${SUMMARY} "$dir/${path.posix.dirname(SUMMARY)}/"`),
  );
  const needs: Record<string, boolean> = {
    "job name": job.name === "Rails API/Test Comparison",
    "parity-outputs-<sha>": upload?.with?.path === "${{ runner.temp }}/parity-outputs/",
    [SUMMARY]: staged,
    "compare.ts --privates": job.steps.some((s) => header(s).includes("compare.ts --privates")),
  };
  for (const step of ["api_compare", "api_compare_privates", "api_calls", "test_compare"])
    needs[step] = names.filter((name) => name === step).length === 1;
  return Object.keys(needs).filter((need) => !needs[need]);
}

describe("stats sync contract: the rails-comparison job", () => {
  const readJob = async (): Promise<Job> => {
    const file = path.join(import.meta.dirname, "../../../../.github/workflows/ci.yml");
    return parse(await readFile(file, "utf-8")).jobs["rails-comparison"];
  };

  it("has each compare step once, and no other step the classifier takes for one", async () => {
    expect(classified(await readJob())).toEqual([
      "api_compare",
      "api_compare_privates",
      "api_calls",
      "test_compare",
    ]);
  });

  it("gives the sync its job name, its artifact and the privates step's command", async () => {
    expect(missingFromFeed(await readJob())).toEqual([]);
  });

  it("is rejected when its compare steps are joined into one parity comparison step", async () => {
    const job = await readJob();
    const compares = (step: Step) => classifyCompareStep(header(step)) !== null;
    const at = job.steps.findIndex(compares);
    const steps = job.steps.filter((step) => !compares(step));
    steps.splice(at, 0, { name: "Comparison", run: "pnpm exec parity comparison" });
    expect(missingFromFeed({ ...job, steps })).toEqual([
      "compare.ts --privates",
      "api_compare",
      "api_compare_privates",
      "api_calls",
      "test_compare",
    ]);
  });
});
