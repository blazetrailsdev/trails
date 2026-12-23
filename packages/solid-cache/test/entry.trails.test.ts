import { Notifications, weeks } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";
import { Entry } from "../lib/index.js";
import { useSolidCache } from "./support/test-helper.js";

async function orders(block: () => Promise<unknown>): Promise<string[]> {
  const sql: string[] = [];
  await Notifications.subscribed(
    (event: { payload: Record<string, unknown> }) => sql.push(String(event.payload.sql)),
    "sql.active_record",
    block,
  );
  return sql.flatMap((s) => s.match(/ORDER BY .*? (?=LIMIT)/g) ?? []);
}

describe("SolidCache::Entry", () => {
  const host = useSolidCache();

  beforeEach(async () => {
    await Entry.loadSchema();
  });

  it("expiry candidates are ordered by the quoted id", async () => {
    const options = { maxAge: weeks(2).toI(), maxEntries: null, maxSize: null };

    expect(await orders(() => Entry.expiryCandidateIds(1, options))).toEqual([
      expect.stringMatching(/[`"]solid_cache_entries[`"]\.[`"]id[`"] ASC/),
    ]);
  });

  it("stats read the oldest entry by the quoted id", async () => {
    const sql = await orders(() => host.lookupStore({}).stats());

    expect(sql.length).toBeGreaterThan(0);
    for (const order of sql) {
      expect(order).toMatch(/[`"]solid_cache_entries[`"]\.[`"]id[`"] ASC/);
    }
  });
});
