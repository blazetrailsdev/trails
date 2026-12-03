import { describe, expect, it } from "vitest";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { ShowExceptions } from "../../../lib/action-dispatch/middleware/show-exceptions.js";
import { DebugExceptions } from "../../../lib/action-dispatch/middleware/debug-exceptions.js";
import { Executor, type ExecutorLike } from "../../../lib/action-dispatch/middleware/executor.js";

describe("rescue layers let a Kernel#throw pass", () => {
  it("a throw from the app reaches the outer catch through ShowExceptions, DebugExceptions and Executor", async () => {
    const reported: unknown[] = [];
    let completed = false;
    const executor: ExecutorLike = {
      runBang: () => ({ completeBang: () => (completed = true) }),
      errorReporter: () => ({ report: (error: unknown) => reported.push(error) }),
    };
    const action = async (_env: RackEnv): Promise<RackResponse> =>
      kernelThrow("warden", { scope: "user" });
    const exceptionsApp = async (): Promise<RackResponse> => [500, {}, ["rendered"]];
    const stack = new ShowExceptions(
      new Executor(new DebugExceptions(action), executor),
      exceptionsApp,
    );
    const env: RackEnv = {
      REQUEST_METHOD: "GET",
      PATH_INFO: "/",
      "action_dispatch.show_exceptions": "all",
      "action_dispatch.show_detailed_exceptions": true,
    };

    const result = await kernelCatch("warden", () => stack.call(env));

    expect(result).toEqual({ scope: "user" });
    expect(reported).toEqual([]);
    expect(completed).toBe(true);
    expect(env["action_dispatch.exception"]).toBeUndefined();
  });
});
