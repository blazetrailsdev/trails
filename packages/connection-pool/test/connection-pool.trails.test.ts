import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { describe, expect, it } from "vitest";
import { ConnectionPool } from "@blazetrails/connection-pool";

describe("ConnectionPool (trails)", () => {
  it("gives sibling blocks on one thread their own connections", async () => {
    let n = 0;
    const pool = new ConnectionPool({ size: 2 }, () => ({ id: ++n }));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const seen: unknown[] = [];

    const siblings = Promise.all([
      pool.with(async (conn) => {
        seen.push(conn);
        await gate;
      }),
      pool.with(async (conn) => {
        seen.push(conn);
        await gate;
      }),
    ]);
    while (seen.length < 2) await Promise.resolve();
    release();
    await siblings;

    expect(seen[0]).not.toBe(seen[1]);
    expect(pool.available()).toBe(2);
  });

  it("reuses the block's connection in a nested with", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => new Object());

    await pool.with(async (outer) => {
      await pool.with((inner) => expect(inner).toBe(outer));
    });
  });

  it("rejects an awaited pool whose checkout times out", async () => {
    const pool = new ConnectionPool({ size: 0, timeout: 0 }, () => new Object());

    await expect(Promise.resolve(pool)).rejects.toThrow(ConnectionPool.TimeoutError);
  });

  it("does not count a connection whose async create rejects", async () => {
    let fail = true;
    const pool = new ConnectionPool({ size: 1, timeout: 0 }, async () => {
      if (fail) throw new RuntimeError("connect failed");
      return new Object();
    });

    await expect(pool.with(() => null)).rejects.toThrow("connect failed");
    fail = false;

    expect(await pool.with((conn) => conn)).toBeInstanceOf(Object);
  });

  it("awaits an async shutdown block", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => ({ closed: false }));
    const conn = await pool.with((c) => c);

    await pool.shutdown(async (c) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      c.closed = true;
    });

    expect(conn.closed).toBe(true);
  });
});
