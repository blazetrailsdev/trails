/**
 * The compare-stats half of the stats sync: the tables a `Rails API/Test
 * Comparison` job log feeds, and the pass that parses each log into them.
 * It runs on whatever connection `Base` holds, so `sync.ts` runs it against
 * `stats.db` and a test against an in-memory database.
 */
import { Base } from "@blazetrails/activerecord";
import { parseJobLog } from "./parse-job-log.js";

/**
 * The one CI job whose logs feed the full-run stats series. Both the log fetch
 * and the compare-stats pass select on it, so a scoped or advisory job, whose
 * log covers only part of the tree, can never write a full-run row.
 */
export const COMPARISON_JOB_NAME = "Rails API/Test Comparison";

/** The SQL predicate both queries select on: `column` names the full comparison job. */
export function comparisonJob(column: string): string {
  return `${column} = '${COMPARISON_JOB_NAME}'`;
}

export class TestCompareStat extends Base {
  static {
    this.tableName = "test_compare_stats";
    this.attribute("id", "big_integer");
    this.attribute("merge_commit_sha", "string");
    this.attribute("pr_number", "integer");
    this.attribute("package", "string");
    this.attribute("matched", "integer");
    this.attribute("total", "integer");
    this.attribute("percent", "float");
    this.attribute("skipped", "integer", { default: 0 });
    this.attribute("files_mapped", "integer", { default: 0 });
    this.attribute("files_total", "integer", { default: 0 });
    this.attribute("misplaced", "integer", { default: 0 });
    this.attribute("assertion_count_mismatch", "integer", { default: 0 });
    this.attribute("assertion_kind_mismatch", "integer", { default: 0 });
  }
}

export class ApiCompareStat extends Base {
  static {
    this.tableName = "api_compare_stats";
    this.attribute("id", "big_integer");
    this.attribute("merge_commit_sha", "string");
    this.attribute("pr_number", "integer");
    this.attribute("package", "string");
    this.attribute("matched", "integer");
    this.attribute("total", "integer");
    this.attribute("percent", "float");
    this.attribute("misplaced", "integer", { default: 0 });
    this.attribute("missing", "integer", { default: 0 });
  }
}

export class ApiComparePrivatesStat extends Base {
  static {
    this.tableName = "api_compare_privates_stats";
    this.attribute("id", "big_integer");
    this.attribute("merge_commit_sha", "string");
    this.attribute("pr_number", "integer");
    this.attribute("package", "string");
    this.attribute("matched", "integer");
    this.attribute("total", "integer");
    this.attribute("percent", "float");
    this.attribute("missing", "integer", { default: 0 });
  }
}

// The two advisory call summaries the --calls run prints. Whole-repo totals, so
// every row is package "all" — kept as a column anyway so these tables have the
// same shape as the other stats tables (and so a future per-package breakdown
// slots in without a migration).
export class ApiCallsStat extends Base {
  static {
    this.tableName = "api_calls_stats";
    this.attribute("id", "big_integer");
    this.attribute("merge_commit_sha", "string");
    this.attribute("pr_number", "integer");
    this.attribute("package", "string");
    this.attribute("matched", "integer");
    this.attribute("total", "integer");
    this.attribute("percent", "float");
    this.attribute("mismatched", "integer", { default: 0 });
  }
}

export class ApiCallArgsStat extends Base {
  static {
    this.tableName = "api_call_args_stats";
    this.attribute("id", "big_integer");
    this.attribute("merge_commit_sha", "string");
    this.attribute("pr_number", "integer");
    this.attribute("package", "string");
    this.attribute("matched", "integer");
    this.attribute("total", "integer");
    this.attribute("percent", "float");
    this.attribute("mismatched", "integer", { default: 0 });
  }
}

export class BumpLedgerStat extends Base {
  static {
    this.tableName = "bump_ledger_stats";
    this.attribute("id", "big_integer");
    this.attribute("merge_commit_sha", "string");
    this.attribute("pr_number", "integer");
    this.attribute("source", "string");
    this.attribute("package", "string");
    this.attribute("kind", "string");
    this.attribute("rows", "integer");
  }
}

export class CompareLog extends Base {
  static {
    this.tableName = "compare_logs";
    this.attribute("id", "big_integer");
    this.attribute("merge_commit_sha", "string");
    this.attribute("pr_number", "integer");
    this.attribute("step_name", "string");
    this.attribute("log_output", "string");
  }
}

const MISSING_STATS_PREDICATE = `
      NOT EXISTS (
        SELECT 1 FROM test_compare_stats tcs
        WHERE tcs.merge_commit_sha = rjl.merge_commit_sha
      )
      OR NOT EXISTS (
        SELECT 1 FROM api_compare_stats acs
        WHERE acs.merge_commit_sha = rjl.merge_commit_sha
      )
      OR (
        -- Only gate on privates stats when the job actually ran the
        -- --privates step. Historical logs from before the step was
        -- added would otherwise loop forever on --refresh.
        rjl.log_output LIKE '%compare.ts --privates%'
        AND NOT EXISTS (
          SELECT 1 FROM api_compare_privates_stats acps
          WHERE acps.merge_commit_sha = rjl.merge_commit_sha
        )
      )
      OR (
        -- Same shape as the privates gate: only expect calls stats from a job
        -- that actually ran the --calls step, so pre-RFC-0095 logs don't make
        -- --refresh reprocess the whole history on every run.
        (
          rjl.log_output LIKE '%compare.ts --calls%'
          OR rjl.log_output LIKE '%compare.ts --wide-calls%'
        )
        AND NOT EXISTS (
          SELECT 1 FROM api_calls_stats acls
          WHERE acls.merge_commit_sha = rjl.merge_commit_sha
        )
      )
      OR (
        rjl.log_output LIKE '%bump-ledger rows: %'
        AND NOT EXISTS (
          SELECT 1 FROM bump_ledger_stats bls
          WHERE bls.merge_commit_sha = rjl.merge_commit_sha
        )
      )
      OR EXISTS (
        WITH expected(step_name, required) AS (
          VALUES
            ('api_compare', 1),
            ('test_compare', 1),
            ('api_compare_privates',
              CASE WHEN rjl.log_output LIKE '%compare.ts --privates%' THEN 1 ELSE 0 END)
        )
        SELECT 1 FROM expected e
        LEFT JOIN compare_logs cl
          ON cl.merge_commit_sha = rjl.merge_commit_sha AND cl.step_name = e.step_name
        WHERE e.required = 1 AND cl.step_name IS NULL
      )
`;

export async function syncCompareStats(
  mode: "latest" | "refresh" | "backfill" | "reparse",
): Promise<number> {
  const limitClause = mode === "latest" ? "LIMIT 50" : "";
  const missingStatsClause = mode === "reparse" ? "" : `AND (${MISSING_STATS_PREDICATE})`;
  const runsToProcess = (
    await (
      await Base.leaseConnection()
    ).selectAll(`
    SELECT rjl.job_id, rjl.merge_commit_sha, rjl.pr_number
    FROM raw_job_logs rjl
    JOIN workflow_jobs wj ON wj.id = rjl.job_id
    WHERE ${comparisonJob("wj.name")}
    AND wj.conclusion = 'success'
    AND rjl.job_id = (
      SELECT rjl2.job_id FROM raw_job_logs rjl2
      JOIN workflow_jobs wj2 ON wj2.id = rjl2.job_id
      WHERE rjl2.merge_commit_sha = rjl.merge_commit_sha
      AND ${comparisonJob("wj2.name")}
      AND wj2.conclusion = 'success'
      ORDER BY wj2.completed_at DESC
      LIMIT 1
    )
    ${missingStatsClause}
    ORDER BY rjl.pr_number DESC
    ${limitClause}
  `)
  ).toArray();

  if (runsToProcess.length === 0) {
    console.log("All compare stats already synced");
    return 0;
  }

  console.log(`Parsing compare stats from ${runsToProcess.length} job logs...`);
  let parsed = 0;
  let zeroParseTestCompare = 0;

  for (const row of runsToProcess) {
    const jobId = row.job_id as number;
    const headSha = row.merge_commit_sha as string;
    const prNumber = row.pr_number as number;

    const logRows = (
      await (
        await Base.leaseConnection()
      ).execQuery(`SELECT log_output FROM raw_job_logs WHERE job_id = ?`, "SQL", [jobId])
    ).toArray();
    if (logRows.length === 0) continue;
    const logs = logRows[0].log_output as string;

    const { stepLogs, testStats, apiStats, apiPrivatesStats, calls, callArgs, ledgerStats } =
      parseJobLog(logs);
    if (stepLogs.size > 0) {
      await CompareLog.upsertAll(
        [...stepLogs.entries()].map(([stepName, output]) => ({
          merge_commit_sha: headSha,
          pr_number: prNumber,
          step_name: stepName,
          log_output: output,
        })),
        { uniqueBy: ["merge_commit_sha", "step_name"] },
      );
    }

    if (testStats.size === 0 && stepLogs.has("test_compare")) {
      zeroParseTestCompare++;
      console.warn(
        `  WARNING: PR #${prNumber} has a test_compare step log but 0 packages parsed — summary-line format drift?`,
      );
    }
    if (testStats.size > 0) {
      await TestCompareStat.upsertAll(
        [...testStats.entries()].map(([pkg, s]) => ({
          merge_commit_sha: headSha,
          pr_number: prNumber,
          package: pkg,
          matched: s.matched,
          total: s.total,
          percent: s.percent,
          skipped: s.skipped,
          files_mapped: s.filesMapped,
          files_total: s.filesTotal,
          misplaced: s.misplaced,
          assertion_count_mismatch: s.assertionCountMismatch,
          assertion_kind_mismatch: s.assertionKindMismatch,
        })),
        { uniqueBy: ["merge_commit_sha", "package"] },
      );
    }

    if (apiStats.size > 0) {
      await ApiCompareStat.upsertAll(
        [...apiStats.entries()].map(([pkg, s]) => ({
          merge_commit_sha: headSha,
          pr_number: prNumber,
          package: pkg,
          matched: s.matched,
          total: s.total,
          percent: s.percent,
          misplaced: s.misplaced,
          missing: s.missing,
        })),
        { uniqueBy: ["merge_commit_sha", "package"] },
      );
    }

    if (apiPrivatesStats.size > 0) {
      await ApiComparePrivatesStat.upsertAll(
        [...apiPrivatesStats.entries()].map(([pkg, s]) => ({
          merge_commit_sha: headSha,
          pr_number: prNumber,
          package: pkg,
          matched: s.matched,
          total: s.total,
          percent: s.percent,
          missing: s.missing,
        })),
        { uniqueBy: ["merge_commit_sha", "package"] },
      );
    }

    // Advisory call summaries. Whole-repo totals printed once by the --calls
    // run, so one row each, under package "all".
    if (calls) {
      await ApiCallsStat.upsertAll(
        [
          {
            merge_commit_sha: headSha,
            pr_number: prNumber,
            package: "all",
            matched: calls.matched,
            total: calls.total,
            percent: calls.percent,
            mismatched: calls.mismatched,
          },
        ],
        { uniqueBy: ["merge_commit_sha", "package"] },
      );
    }
    if (callArgs) {
      await ApiCallArgsStat.upsertAll(
        [
          {
            merge_commit_sha: headSha,
            pr_number: prNumber,
            package: "all",
            matched: callArgs.matched,
            total: callArgs.total,
            percent: callArgs.percent,
            mismatched: callArgs.mismatched,
          },
        ],
        { uniqueBy: ["merge_commit_sha", "package"] },
      );
    }

    if (ledgerStats.length > 0) {
      await BumpLedgerStat.upsertAll(
        ledgerStats.map((l) => ({ merge_commit_sha: headSha, pr_number: prNumber, ...l })),
        { uniqueBy: ["merge_commit_sha", "source", "package", "kind"] },
      );
    }

    if (stepLogs.size > 0 || testStats.size > 0 || apiStats.size > 0 || apiPrivatesStats.size > 0) {
      parsed++;
      const totalTests = [...testStats.values()].reduce((sum, s) => sum + s.matched, 0);
      const totalApi = [...apiStats.values()].reduce((sum, s) => sum + s.matched, 0);
      const totalApiPrivates = [...apiPrivatesStats.values()].reduce(
        (sum, s) => sum + s.matched,
        0,
      );
      const logSteps = [...stepLogs.keys()].join(", ");
      const callsNote = calls ? `, calls ${calls.matched}/${calls.total}` : "";
      const argsNote = callArgs ? `, call args ${callArgs.matched}/${callArgs.total}` : "";
      console.log(
        `  PR #${prNumber}: ${testStats.size} test packages (${totalTests} matched), ${apiStats.size} api packages (${totalApi} matched), ${apiPrivatesStats.size} api-privates packages (${totalApiPrivates} matched)${callsNote}${argsNote}, logs: [${logSteps}]`,
      );
    }
  }

  if (zeroParseTestCompare > 0) {
    console.warn(
      `\n  WARNING: ${zeroParseTestCompare} job log(s) had a test_compare step but produced no package rows. ` +
        `The test_compare_stats feed is going stale — check parseTestCompareFromLogs against the current summary format.`,
    );
  }

  return parsed;
}
