import { Notifications } from "@blazetrails/activesupport";
import { beforeAll, describe, expect, it } from "vitest";
import "./support/dummy-application.js";
import { BlockedExecution, Job, ReadyExecution } from "../lib/index.js";
import { loadAppSchema } from "./support/queue-schema.js";
import "./test-helper.js";

async function orders(block: () => Promise<unknown>): Promise<string[]> {
  const sql: string[] = [];
  await Notifications.subscribed(
    (event: { payload: Record<string, unknown> }) => sql.push(String(event.payload.sql)),
    "sql.active_record",
    block,
  );
  return sql.flatMap((s) => s.match(/ORDER BY \S+ ASC/g) ?? []);
}

describe("SolidQueue::Execution", () => {
  beforeAll(async () => {
    await loadAppSchema();
    await Job.loadSchema();
    await ReadyExecution.loadSchema();
    await BlockedExecution.loadSchema();
  });

  it("discarding orders by the quoted job_id", async () => {
    const quoted = expect.stringMatching(/[`"]solid_queue_ready_executions[`"]\.[`"]job_id[`"]/);

    expect(await orders(() => ReadyExecution.discardAllInBatches())).toEqual([quoted]);
    expect(await orders(() => ReadyExecution.discardAllFromJobs([new Job({ id: 1 })]))).toEqual([
      quoted,
    ]);
  });

  it("unblocking orders by the quoted concurrency_key", async () => {
    expect(await orders(() => BlockedExecution.unblock(1))).toEqual([
      expect.stringMatching(/[`"]solid_queue_blocked_executions[`"]\.[`"]concurrency_key[`"]/),
    ]);
  });
});
