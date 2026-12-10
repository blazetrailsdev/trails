import { beforeEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Process } from "@blazetrails/ruby-compat/process";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ConnectionPool } from "../lib/index.js";

type Stub = { currentTime(): number };

describe("TestConnectionPoolTimedStack", () => {
  let stack: InstanceType<typeof ConnectionPool.TimedStack<object>>;

  beforeEach(() => {
    stack = new ConnectionPool.TimedStack(() => new Object());
  });

  it("empty eh", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());

    expect(stack).not.toBeEmpty();

    const popped = await stack.pop();

    expect(stack).toBeEmpty();

    await stack.push(popped!);

    expect(stack).not.toBeEmpty();
  });

  it("length", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());

    expect(stack.length()).toBe(1);

    const popped = await stack.pop();

    expect(stack.length()).toBe(0);

    await stack.push(popped!);

    expect(stack.length()).toBe(1);
  });

  it("length after shutdown reload for no create stack", async () => {
    expect(stack.length()).toBe(0);

    await stack.push(new Object());

    expect(stack.length()).toBe(1);

    await stack.shutdown({ reload: true }, () => {});

    expect(stack.length()).toBe(0);
  });

  it("length after shutdown reload with checked out conn", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());
    const conn = await stack.pop();
    await stack.shutdown({ reload: true }, () => {});
    expect(stack.length()).toBe(0);
    await stack.push(conn!);
    expect(stack.length()).toBe(1);
  });

  it("idle", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());

    expect(stack.idle()).toBe(0);

    const popped = await stack.pop();

    expect(stack.idle()).toBe(0);

    await stack.push(popped!);

    expect(stack.idle()).toBe(1);
  });

  it("object creation fails", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 2 }, (): object => {
      throw new RuntimeError("failure");
    });

    let error = (await stack.pop().catch((e: unknown) => e)) as Error;
    expect(error.message).toBe("failure");

    error = (await stack.pop().catch((e: unknown) => e)) as Error;
    expect(error.message).toBe("failure");

    expect(stack).not.toBeEmpty();
    expect(stack.length()).toBe(2);
  });

  it("pop", async () => {
    const object = new Object();
    await stack.push(object);

    const popped = await stack.pop();

    expect(popped).toBe(object);
  });

  it("pop empty", async () => {
    const popped = stack.pop({ timeout: 0 });
    await expect(popped).rejects.toThrow(ConnectionPool.TimeoutError);
    const e = await popped.catch((error: unknown) => error);
    expect((e as Error).message).toBe("Waited 0 sec, 0/0 available");

    expect(await stack.pop({ timeout: 0, exception: false })).toBeNull();
  });

  it("pop empty custom exception", async () => {
    const popped = stack.pop({ timeout: 0, exception: RuntimeError });
    await expect(popped).rejects.toThrow(RuntimeError);
    const e = await popped.catch((error: unknown) => error);
    expect((e as Error).message).toBe("Waited 0 sec, 0/0 available");
  });

  it("pop full", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());

    const popped = await stack.pop();

    expect(popped).not.toBeNull();
    expect(stack).toBeEmpty();
  });

  it("pop full with extra conn pushed", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());
    const popped = await stack.pop();

    await stack.push(new Object());
    await stack.push(popped!);

    expect(stack.length()).toBe(2);

    await stack.shutdown({ reload: true }, () => {});

    expect(stack.length()).toBe(1);
    await stack.pop();
    await expect(stack.pop({ timeout: 0 })).rejects.toThrow(ConnectionPool.TimeoutError);
  });

  it("pop wait", async () => {
    const thread = new Thread(() => stack.pop());

    while (thread.status === "run") await Thread.pass();

    const object = new Object();

    await stack.push(object);

    expect(await thread.value()).toBe(object);
  });

  it("pop shutdown", async () => {
    await stack.shutdown(() => {});

    await expect(stack.pop()).rejects.toThrow(ConnectionPool.PoolShuttingDownError);
  });

  it("pop shutdown reload", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());
    const object = await stack.pop();
    await stack.push(object!);

    await stack.shutdown({ reload: true }, () => {});

    expect(await stack.pop()).not.toBe(object);
  });

  it("pop raises error if shutdown reload is run and connection is still in use", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());
    await stack.pop();
    await stack.shutdown({ reload: true }, () => {});
    await expect(stack.pop({ timeout: 0 })).rejects.toThrow(ConnectionPool.TimeoutError);
  });

  it("push", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());

    const conn = await stack.pop();

    await stack.push(conn!);

    expect(stack).not.toBeEmpty();
  });

  it("push shutdown", async () => {
    const called: object[] = [];

    await stack.shutdown((object) => {
      called.push(object);
    });

    await stack.push(new Object());

    expect(called).not.toBeEmpty();
    expect(stack).toBeEmpty();
  });

  it("shutdown", async () => {
    await stack.push(new Object());

    const called: object[] = [];

    await stack.shutdown((object) => {
      called.push(object);
    });

    expect(called).not.toBeEmpty();
    expect(stack).toBeEmpty();
  });

  it("shutdown can be called after error", async () => {
    for (let i = 0; i < 3; i++) await stack.push(new Object());

    const called: object[] = [];
    const closingError = "error in closing connection";
    let raiseError = true;
    const shutdownProc = (conn: object) => {
      called.push(conn);
      if (raiseError) {
        raiseError = false;
        throw new RuntimeError(closingError);
      }
    };

    await expect(stack.shutdown(shutdownProc)).rejects.toThrow(closingError);

    expect(called.length).toBe(1);

    await stack.shutdown(shutdownProc);
    expect(called.length).toBe(3);
  });

  it("reap can be called after error", async () => {
    for (let i = 0; i < 3; i++) await stack.push(new Object());

    const called: object[] = [];
    const closingError = "error in closing connection";
    let raiseError = true;
    const reapProc = (conn: object) => {
      called.push(conn);
      if (raiseError) {
        raiseError = false;
        throw new RuntimeError(closingError);
      }
    };

    await expect(stack.reap({ idleSeconds: 0 }, reapProc)).rejects.toThrow(closingError);

    expect(called.length).toBe(1);

    await stack.reap({ idleSeconds: 0 }, reapProc);
    expect(called.length).toBe(3);
  });

  it("reap", async () => {
    await stack.push(new Object());

    const called: object[] = [];

    await stack.reap({ idleSeconds: 0 }, (object) => {
      called.push(object);
    });

    expect(called).not.toBeEmpty();
    expect(stack).toBeEmpty();
  });

  it("reap full stack", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());
    await stack.push((await stack.pop())!);

    await stack.reap({ idleSeconds: 0 }, () => null);

    expect(await stack.pop()).not.toBeNull();
  });

  it("reap large idle seconds", async () => {
    await stack.push(new Object());

    const called: object[] = [];

    await stack.reap({ idleSeconds: 100 }, (object) => {
      called.push(object);
    });

    expect(called).toBeEmpty();
    expect(stack).not.toBeEmpty();
  });

  it("reap no block", async () => {
    await expect(stack.reap({ idleSeconds: 0 })).rejects.toThrow(ArgumentError);
  });

  it("reap non numeric idle seconds", async () => {
    await expect(stack.reap({ idleSeconds: "0" }, (object) => object)).rejects.toThrow(
      ArgumentError,
    );
  });

  async function reapWithStubbedTimes(idleSeconds: number): Promise<{
    stack: InstanceType<typeof ConnectionPool.TimedStack<object>>;
    called: object[];
    conn1: object;
    conn2: object;
  }> {
    const stack = new ConnectionPool.TimedStack({ size: 2 }, () => new Object());
    const stubbedTime = Process.clockGettime(Process.CLOCK_MONOTONIC);
    const conn1 = (await stack.pop())!;
    const conn2 = (await stack.pop())!;

    const spy = vi.spyOn(stack as unknown as Stub, "currentTime");
    spy.mockReturnValue(stubbedTime);
    await stack.push(conn1);

    spy.mockReturnValue(stubbedTime + 1);
    await stack.push(conn2);

    const called: object[] = [];

    spy.mockReturnValue(stubbedTime + 2);
    await stack.reap({ idleSeconds }, (object) => {
      called.push(object);
    });
    spy.mockRestore();
    return { stack, called, conn1, conn2 };
  }

  it("reap with multiple connections", async () => {
    const { stack, called, conn1 } = await reapWithStubbedTimes(1.5);

    expect(called).toEqual([conn1]);
    expect(stack).not.toBeEmpty();
    expect(stack.idle()).toBe(1);
  });

  it("reap with multiple connections and zero idle seconds", async () => {
    const { stack, called, conn1, conn2 } = await reapWithStubbedTimes(0);

    expect(called).toEqual([conn1, conn2]);
    expect(stack.idle()).toBe(0);
  });

  it("reap with multiple connections and idle seconds outside range", async () => {
    const { stack, called } = await reapWithStubbedTimes(3);

    expect(called).toBeEmpty();
    expect(stack.idle()).toBe(2);
  });

  it("reap does not loop continuously", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 2 }, () => new Object());
    await stack.push(new Object());
    await stack.push(new Object());

    let closeAttempts = 0;
    await stack.reap({ idleSeconds: 0 }, async (conn) => {
      if (closeAttempts >= 2) {
        // eslint-disable-next-line vitest/no-conditional-expect
        expect.unreachable("Reap is stuck in a loop");
      }
      closeAttempts += 1;
      await stack.push(conn);
    });

    expect(closeAttempts).toBe(2);
  });
});
