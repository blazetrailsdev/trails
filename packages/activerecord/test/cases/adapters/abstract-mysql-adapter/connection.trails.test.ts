import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { leaseMysqlAdapter, Mysql2Adapter, MYSQL_TEST_CONFIG } from "./test-helper.js";
import {
  NoDatabaseError,
  DatabaseConnectionError,
  ConnectionNotEstablished,
} from "../../../../lib/errors.js";
import mysql from "mysql2/promise";
import { currentAdapter } from "../../../support/adapter-helper.js";

function clearVersionCache(adapter: Mysql2Adapter): void {
  (
    adapter.pool as unknown as { poolConfig: { setServerVersion: (v: unknown) => void } }
  ).poolConfig.setServerVersion(null);
}

describe.runIf(currentAdapter("Mysql2Adapter"))("Mysql2Adapter", () => {
  let adapter: Mysql2Adapter;
  beforeEach(async () => {
    adapter = await leaseMysqlAdapter();
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    clearVersionCache(adapter);
    await adapter.verifyBang();
  });

  describe("ConnectionTest", () => {
    it("active after discard", async () => {
      await adapter.execute("SELECT 1");
      const socket = (
        adapter._rawConnection as unknown as {
          connection?: { connection?: { stream?: { destroy?: () => void } } };
        }
      )?.connection?.connection?.stream;
      expect(await adapter.active()).toBe(true);
      await adapter.discardBang();
      expect(await adapter.active()).toBe(false);
      socket?.destroy?.();
    });

    it("discard abandons the raw connection without closing it", async () => {
      await adapter.execute("SELECT 1");
      const raw = adapter._rawConnection;
      expect(raw).not.toBeNull();
      const endSpy = vi.spyOn(raw!, "close");
      const socket = (
        raw as unknown as {
          connection?: { connection?: { stream?: { destroy?: () => void } } };
        }
      )?.connection?.connection?.stream;
      try {
        await adapter.discardBang();
        expect(endSpy).not.toHaveBeenCalled();
        expect(await adapter.active()).toBe(false);
      } finally {
        socket?.destroy?.();
      }
    });
  });

  describe("connect error translation", () => {
    function makeDriverError(errno: number, message = "driver error"): Error {
      const e = new Error(message) as Error & { errno: number; code: string };
      e.errno = errno;
      e.code = `ER_${errno}`;
      return e;
    }

    function stubCreateConnection(err: Error): void {
      vi.spyOn(mysql, "createConnection").mockRejectedValue(err);
    }

    afterEach(() => vi.restoreAllMocks());

    it("maps ER_BAD_DB_ERROR (1049) to NoDatabaseError", async () => {
      const a = new Mysql2Adapter({ host: "localhost", username: "root", database: "no_such_db" });
      stubCreateConnection(makeDriverError(1049));
      try {
        await expect(a.execute("SELECT 1")).rejects.toBeInstanceOf(NoDatabaseError);
      } finally {
        await a.disconnectBang();
      }
    });

    it("maps ER_ACCESS_DENIED_ERROR (1045) to DatabaseConnectionError", async () => {
      const a = new Mysql2Adapter({ host: "localhost", username: "baduser", database: "test" });
      stubCreateConnection(makeDriverError(1045));
      try {
        const err = (await a.execute("SELECT 1").catch((e: Error) => e)) as Error;
        expect(err).toBeInstanceOf(DatabaseConnectionError);
        expect(err.message).toContain("baduser");
      } finally {
        await a.disconnectBang();
      }
    });

    it("maps ER_ACCESS_DENIED_ERROR to DatabaseConnectionError with the username key", async () => {
      const a = new Mysql2Adapter({
        host: "localhost",
        username: "myuser",
        password: "pw",
        database: "test",
      });
      stubCreateConnection(makeDriverError(1045));
      try {
        const err = (await a.execute("SELECT 1").catch((e: Error) => e)) as Error;
        expect(err).toBeInstanceOf(DatabaseConnectionError);
        expect(err.message).toContain("myuser");
      } finally {
        await a.disconnectBang();
      }
    });

    it("maps ER_CONN_HOST_ERROR (2003) to DatabaseConnectionError with hostname", async () => {
      const a = new Mysql2Adapter({
        host: "myhost.example.com",
        username: "root",
        database: "test",
      });
      stubCreateConnection(makeDriverError(2003));
      try {
        const err = (await a.execute("SELECT 1").catch((e: Error) => e)) as Error;
        expect(err).toBeInstanceOf(DatabaseConnectionError);
        expect(err.message).toContain("myhost.example.com");
      } finally {
        await a.disconnectBang();
      }
    });

    it("maps unknown errno to ConnectionNotEstablished", async () => {
      const a = new Mysql2Adapter({ ...MYSQL_TEST_CONFIG });
      stubCreateConnection(makeDriverError(9999, "something went wrong"));
      try {
        await expect(a.execute("SELECT 1")).rejects.toBeInstanceOf(ConnectionNotEstablished);
      } finally {
        await a.disconnectBang();
      }
    });
  });
});
