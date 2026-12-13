import { afterAll, describe, it, expect } from "vitest";
import { Base } from "../../../lib/base.js";
import type { AbstractAdapter } from "../../../lib/connection-adapters/abstract-adapter.js";
import { inMemoryDb } from "../../support/adapter-helper.js";
import { restoreWorkerConnection } from "../../support/connection.js";
import { fixtures } from "../../support/use-fixtures.js";

describe.skipIf(inMemoryDb())("a pool replaced inside a transactional test", () => {
  fixtures({});
  let replaced: AbstractAdapter;

  afterAll(restoreWorkerConnection);

  it("is pinned when the test replaces it", async () => {
    replaced = await Base.leaseConnection();
    await replaced.execute("SELECT 1");
    expect(replaced.isConnected()).toBe(true);
    await Base.establishConnection({ ...Base.connectionDbConfig().configurationHash });
    expect(Base.connectionPool()).not.toBe(replaced.pool);
  });

  it("is left disconnected by that test's teardown", () => {
    expect(replaced.isConnected()).toBe(false);
  });
});
