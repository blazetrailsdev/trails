/**
 * Every value the live stats sync, `syncJobLogs` of trailmap's
 * `lib/stats-sync/sync.ts`, extracts from one `Rails API/Test Comparison` job log,
 * through its own files. Only the bump-ledger rows have no reader there. The
 * committed `*.expected.ts` beside each fixture is a {@link ContractValues}, so the
 * equivalence harness can import the expectation as data.
 */
import { type BumpLedgerStat, parseBumpLedgerSummaries } from "./parse-bump-history.js";
import { extractStepLogs } from "./trailmap/extract-step-logs.js";
import { parseApiCompareFromLogs } from "./trailmap/parse-api-compare.js";
import { type CallSummary, parseCallSummariesFromLogs } from "./trailmap/parse-call-summaries.js";
import {
  type TestComparePackageStats,
  parseTestCompareFromLogs,
} from "./trailmap/parse-test-compare.js";

type ApiComparePackageStats =
  ReturnType<typeof parseApiCompareFromLogs> extends Map<string, infer Stats> ? Stats : never;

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
  const step = (name: string) => stepLogs.get(name) ?? "";
  const { calls, callArgs } = parseCallSummariesFromLogs(step("api_calls"));
  return {
    steps: [...stepLogs.keys()],
    api: Object.fromEntries(parseApiCompareFromLogs(step("api_compare") || logs)),
    privates: Object.fromEntries(parseApiCompareFromLogs(step("api_compare_privates"))),
    tests: Object.fromEntries(parseTestCompareFromLogs(logs)),
    calls,
    callArgs,
    ledger: parseBumpLedgerSummaries(logs),
  };
}
