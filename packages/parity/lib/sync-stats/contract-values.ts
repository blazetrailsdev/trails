/**
 * Every value the live stats sync, trailmap's, extracts from one `Rails API/Test Comparison` job
 * log, read by trailmap's own step reader and parsers. The committed
 * `*.expected.ts` beside each fixture is a {@link ContractValues}, so the
 * equivalence harness can import the expectation as data.
 */
import type { BumpLedgerStat } from "./parse-bump-history.js";
import { type ApiComparePackageStats, parseJobLog } from "./parse-job-log.js";
import { extractStepLogs } from "./trailmap/extract-step-logs.js";
import type { CallSummary } from "./trailmap/parse-call-summaries.js";
import type { TestComparePackageStats } from "./trailmap/parse-test-compare.js";

export interface ContractValues {
  /** The `compare_logs.step_name`s, in log order. */
  steps: string[];
  /** `api_compare_stats` rows. */
  api: Record<string, ApiComparePackageStats>;
  /** `api_compare_privates_stats` rows. */
  privates: Record<string, ApiComparePackageStats>;
  /** `test_compare_stats` rows. */
  tests: Record<string, TestComparePackageStats>;
  /** `api_calls_stats` / `api_call_args_stats`, package `all`. */
  calls: CallSummary | null;
  callArgs: CallSummary | null;
  /** `bump_ledger_stats` rows. */
  ledger: BumpLedgerStat[];
}

export function contractValues(logs: string): ContractValues {
  const stats = parseJobLog(logs, extractStepLogs);
  return {
    steps: [...stats.stepLogs.keys()],
    api: Object.fromEntries(stats.apiStats),
    privates: Object.fromEntries(stats.apiPrivatesStats),
    tests: Object.fromEntries(stats.testStats),
    calls: stats.calls,
    callArgs: stats.callArgs,
    ledger: stats.ledgerStats,
  };
}
