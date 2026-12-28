import { setTimeout as sleep } from "node:timers/promises";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Base } from "../../lib/base.js";
import { ConnectionTimeoutError } from "../../lib/errors.js";
import { inMemoryDb } from "../support/adapter-helper.js";
import { fixtures } from "../support/use-fixtures.js";

describe.skipIf(inMemoryDb())("PooledConnectionsTest", () => {
  fixtures({}, { useTransactionalTests: false });

  let connection: Record<string, unknown>;
  let connectionCount: number;
  let timedOut: number;

  beforeEach(async () => {
    connection = (await Base.removeConnection())!.configurationHash;
  });

  afterEach(async () => {
    await Base.connectionHandler.clearAllConnectionsBang("all");
    await Base.establishConnection(connection);
  });

  async function checkoutCheckinConnections(
    maxConnections: number,
    threads: number,
  ): Promise<void> {
    await Base.establishConnection({ ...connection, maxConnections, checkoutTimeout: 0.5 });
    connectionCount = 0;
    timedOut = 0;
    for (let i = 0; i < threads; i++) {
      await new Thread(async () => {
        try {
          const conn = await Base.connectionPool().checkout();
          await sleep(100);
          Base.connectionPool().checkin(conn);
          connectionCount += 1;
        } catch (err) {
          if (!(err instanceof ConnectionTimeoutError)) throw err;
          timedOut += 1;
        }
      }).join();
    }
  }

  async function checkoutCheckinConnectionsLoop(
    maxConnections: number,
    loops: number,
  ): Promise<void> {
    await Base.establishConnection({ ...connection, maxConnections, checkoutTimeout: 0.5 });
    connectionCount = 0;
    timedOut = 0;
    for (let i = 0; i < loops; i++) {
      try {
        const conn = await Base.connectionPool().checkout();
        Base.connectionPool().checkin(conn);
        connectionCount += 1;
        await (await Base.leaseConnection()).dataSources();
      } catch (err) {
        if (!(err instanceof ConnectionTimeoutError)) throw err;
        timedOut += 1;
      }
    }
  }

  it("pooled connection checkin one", async () => {
    await checkoutCheckinConnections(1, 2);
    expect(connectionCount).toBe(2);
    expect(timedOut).toBe(0);
    expect(Base.connectionPool().connections.length).toBe(1);
  });

  it("pooled connection checkin two", async () => {
    await checkoutCheckinConnectionsLoop(2, 3);
    expect(connectionCount).toBe(3);
    expect(timedOut).toBe(0);
    expect(Base.connectionPool().connections.length).toBe(2);
  });

  it("pooled connection remove", async () => {
    await Base.establishConnection({ ...connection, maxConnections: 2, checkoutTimeout: 0.5 });
    const oldConnection = await Base.leaseConnection();
    const extraConnection = await Base.connectionPool().checkout();
    await Base.connectionPool().remove(extraConnection);
    expect(await Base.leaseConnection()).toBe(oldConnection);
  });
});
