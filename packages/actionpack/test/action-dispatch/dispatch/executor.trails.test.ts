import { describe, it, expect } from "vitest";
import { Handler } from "@blazetrails/rackup";
import type { RackResponse } from "@blazetrails/rack";
import { ErrorReporter } from "@blazetrails/activesupport";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Executor, type ExecutorLike } from "../../../lib/action-dispatch/middleware/executor.js";

await Handler.get("node");

describe("Executor execution context", () => {
  it("runs completeBang in the request's execution context", async () => {
    let requestThread: Thread | undefined;
    let completed!: (thread: Thread) => void;
    const completeThread = new Promise<Thread>((resolve) => (completed = resolve));
    const executor: ExecutorLike = {
      runBang: () => ({ completeBang: () => completed(Thread.current()) }),
      errorReporter: () => ({ report: () => {} }),
    };
    const mw = new Executor(async () => {
      requestThread = Thread.current();
      return [200, {}, [""]] as unknown as RackResponse;
    }, executor);

    const server = await Handler.Node.start((env) => mw.call(env), { Port: 0, Host: "127.0.0.1" });
    try {
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;
      await (await fetch(`http://127.0.0.1:${port}/`)).text();

      expect(await completeThread).toBe(requestThread);
      expect(requestThread).not.toBe(Thread.main);
    } finally {
      await Handler.Node.shutdown();
    }
  });
});

describe("Executor error reporting", () => {
  it("waits for an async subscriber before it re-raises", async () => {
    const log: string[] = [];
    const reporter = new ErrorReporter({
      async report(error) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        log.push(`reported ${error.message}`);
      },
    });
    const executor: ExecutorLike = {
      runBang: () => ({ completeBang: () => log.push("complete") }),
      errorReporter: () => reporter,
    };
    const mw = new Executor(async () => {
      throw new Error("Oops");
    }, executor);

    await expect(mw.call({})).rejects.toThrow("Oops");
    expect(log).toEqual(["reported Oops", "complete"]);
  });
});
