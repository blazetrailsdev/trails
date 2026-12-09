/**
 * Every value the stats sync extracts from one `Rails API/Test Comparison` job
 * log, computed by the same calls, on the same inputs, that `syncJobLogs`
 * (`lib/sync-stats/sync.ts`) makes before it writes its tables. The committed
 * `*.expected.ts` beside each fixture is a {@link ContractValues}, so the
 * equivalence harness can import the expectation as data.
 */
import type { ApiComparePackageStats } from "../../../../lib/sync-stats/parse-api-compare.js";
import { parseApiCompareFromLogs } from "../../../../lib/sync-stats/parse-api-compare.js";
import type { BumpLedgerStat } from "../../../../lib/sync-stats/parse-bump-history.js";
import { parseBumpLedgerSummaries } from "../../../../lib/sync-stats/parse-bump-history.js";
import type { CallSummary } from "../../../../lib/sync-stats/parse-call-summaries.js";
import { parseCallSummariesFromLogs } from "../../../../lib/sync-stats/parse-call-summaries.js";
import type { TestComparePackageStats } from "../../../../lib/sync-stats/parse-test-compare.js";
import { parseTestCompareFromLogs } from "../../../../lib/sync-stats/parse-test-compare.js";
import { extractStepLogs } from "../../../../lib/sync-stats/extract-step-logs.js";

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
  const stepLogs = extractStepLogs(logs);
  const apiStepLog = stepLogs.get("api_compare") ?? "";
  const apiPrivatesStepLog = stepLogs.get("api_compare_privates") ?? "";
  const { calls, callArgs } = parseCallSummariesFromLogs(stepLogs.get("api_calls") ?? "");
  return {
    steps: [...stepLogs.keys()],
    api: Object.fromEntries(parseApiCompareFromLogs(apiStepLog || logs)),
    privates: Object.fromEntries(parseApiCompareFromLogs(apiPrivatesStepLog)),
    tests: Object.fromEntries(parseTestCompareFromLogs(logs)),
    calls,
    callArgs,
    ledger: parseBumpLedgerSummaries(logs),
  };
}
