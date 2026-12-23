import { describe, it, beforeEach, expect, vi } from "vitest";
import { leaseMysqlAdapter, Mysql2Adapter, MYSQL_TEST_URL } from "./test-helper.js";
import { currentAdapter } from "../../../support/adapter-helper.js";

describe.runIf(currentAdapter("Mysql2Adapter"))("Mysql2Adapter#executeBatch", () => {
  let adapter: Mysql2Adapter;
  beforeEach(async () => {
    adapter = await leaseMysqlAdapter();
  });

  describe("combine_multi_statements", () => {
    it("sends the statements as one packet when they fit in max_allowed_packet", async () => {
      await adapter.maxAllowedPacket();
      const rawExecute = vi
        .spyOn(adapter as unknown as Record<string, () => unknown>, "rawExecute")
        .mockResolvedValue(undefined);
      let calls: unknown[][];
      try {
        await adapter.executeBatch(["SELECT 1", "SELECT 2"], "Batch");
      } finally {
        calls = rawExecute.mock.calls.slice();
        rawExecute.mockRestore();
      }

      expect(calls.map((call) => call[0])).toEqual(["SELECT 1;\nSELECT 2"]);
    });

    it("batches even when the connection config disables multiple statements", async () => {
      const testAdapter = new Mysql2Adapter({
        uri: MYSQL_TEST_URL,
        multipleStatements: false,
      });
      try {
        await testAdapter.executeBatch(["SELECT 1 AS v", "SELECT 2 AS v"], "Batch");
        await expect(testAdapter.execute("SELECT 1;\nSELECT 2")).rejects.toThrow(/SQL syntax/);
      } finally {
        await testAdapter.disconnectBang();
      }
    });

    it("batches when the config negates MULTI_STATEMENTS", async () => {
      const testAdapter = new Mysql2Adapter({
        uri: MYSQL_TEST_URL,
        flags: ["-MULTI_STATEMENTS"],
      });
      const rawExecute = vi.spyOn(
        testAdapter as unknown as Record<string, () => unknown>,
        "rawExecute",
      );
      let calls: unknown[][];
      try {
        await testAdapter.executeBatch(["SELECT 1", "SELECT 2"], "Batch");
      } finally {
        calls = rawExecute.mock.calls.slice();
        rawExecute.mockRestore();
        await testAdapter.disconnectBang();
      }

      expect(calls.filter((call) => call[7] === true).map((call) => call[0])).toEqual([
        "SELECT 1;\nSELECT 2",
      ]);
    });

    it("splits the statements against the server reported max_allowed_packet", async () => {
      const maxAllowedPacket = await adapter.maxAllowedPacket();
      expect(maxAllowedPacket).not.toBeNull();

      const filler = "x".repeat(Math.floor(maxAllowedPacket! / 2));
      const statements = [`SELECT '${filler}'`, `SELECT '${filler}'`, `SELECT '${filler}'`];

      const rawExecute = vi
        .spyOn(adapter as unknown as Record<string, () => unknown>, "rawExecute")
        .mockResolvedValue(undefined);
      let calls: unknown[][];
      try {
        await adapter.executeBatch(statements, "Batch");
      } finally {
        calls = rawExecute.mock.calls.slice();
        rawExecute.mockRestore();
      }

      expect(calls.length).toBe(3);
      for (const [sql] of calls) {
        expect(String(sql).includes(";\n")).toBe(false);
      }
    });
  });
});
