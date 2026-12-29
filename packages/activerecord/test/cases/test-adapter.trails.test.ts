import { describe, expect, test } from "vitest";
import { Base } from "../../lib/base.js";
import { newRawTestAdapter } from "../support/test-adapter.js";
import { currentAdapter, inMemoryDb } from "../support/adapter-helper.js";

describe("ambientPoolConfiguration", () => {
  test.skipIf(inMemoryDb())("newRawTestAdapter opens the database Base rides", async () => {
    const adapter = newRawTestAdapter();
    try {
      expect(await adapter.tableExists("posts")).toBe(true);
    } finally {
      await adapter.disconnectBang();
    }
  });

  test.skipIf(!currentAdapter("SQLite3Adapter"))(
    "newRawTestAdapter opens sqlite with the ambient strict setting",
    async () => {
      const adapter = newRawTestAdapter();
      try {
        expect(
          Boolean((adapter as unknown as { _config: { strict?: unknown } })._config.strict),
        ).toBe(Boolean(Base.connectionPool().dbConfig.configurationHash.strict));
      } finally {
        await adapter.disconnectBang();
      }
    },
  );
});
