/**
 * Every value `syncJobLogs` extracts from one `Rails API/Test Comparison` job
 * log, before it writes its tables: which parser reads which step, and the
 * whole-log fallbacks. Only the dormant stats sync here calls this.
 *
 * Hard rules: no node:* imports, no process.*, no I/O.
 */
import { extractStepLogs } from "./extract-step-logs.js";
import { type BumpLedgerStat, parseBumpLedgerSummaries } from "./parse-bump-history.js";
import { parsePostCompareGates } from "./parse-post-compare-gates.js";
import { parseApiCompareFromLogs } from "./trailmap/parse-api-compare.js";
import { type CallSummary, parseCallSummariesFromLogs } from "./trailmap/parse-call-summaries.js";
import {
  type TestComparePackageStats,
  parseTestCompareFromLogs,
} from "./trailmap/parse-test-compare.js";

export type ApiCompareStats = ReturnType<typeof parseApiCompareFromLogs>;

export interface JobLogStats {
  stepLogs: Map<string, string>;
  testStats: Map<string, TestComparePackageStats>;
  apiStats: ApiCompareStats;
  apiPrivatesStats: ApiCompareStats;
  calls: CallSummary | null;
  callArgs: CallSummary | null;
  ledgerStats: BumpLedgerStat[];
}

export function parseJobLog(logs: string): JobLogStats {
  const stepLogs = extractStepLogs(logs);
  for (const [script, gate] of parsePostCompareGates(stepLogs.get("post_compare_gates") ?? "")) {
    const result = gate.passed ? "passed" : "FAILED";
    stepLogs.set(
      `post_compare:${script}`,
      `${gate.output}\n${script}: ${result} in ${gate.seconds}s`,
    );
  }
  // Parse the public-API step in isolation so the privates step (same log
  // format, appended below it) doesn't overwrite entries.
  const apiStepLog = stepLogs.get("api_compare") ?? "";
  const apiPrivatesStepLog = stepLogs.get("api_compare_privates") ?? "";
  const { calls, callArgs } = parseCallSummariesFromLogs(stepLogs.get("api_calls") ?? "");
  return {
    stepLogs,
    testStats: parseTestCompareFromLogs(logs),
    apiStats: apiStepLog ? parseApiCompareFromLogs(apiStepLog) : parseApiCompareFromLogs(logs),
    apiPrivatesStats: apiPrivatesStepLog
      ? parseApiCompareFromLogs(apiPrivatesStepLog)
      : parseApiCompareFromLogs(""),
    calls,
    callArgs,
    ledgerStats: parseBumpLedgerSummaries(logs),
  };
}
