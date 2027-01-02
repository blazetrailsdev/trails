import { describe, expect, it } from "vitest";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { ShowExceptions } from "../../../lib/action-dispatch/middleware/show-exceptions.js";
import { DebugExceptions } from "../../../lib/action-dispatch/middleware/debug-exceptions.js";
import { Callbacks } from "../../../lib/action-dispatch/middleware/callbacks.js";
import { Base } from "../../../lib/action-controller/base.js";
import { Request } from "../../../lib/action-dispatch/http/request.js";
import { Response } from "../../../lib/action-dispatch/http/response.js";
import { Executor, type ExecutorLike } from "../../../lib/action-dispatch/middleware/executor.js";

describe("rescue layers let a Kernel#throw pass", () => {
  it("a throw from the app reaches the outer catch through ShowExceptions, DebugExceptions and Executor", async () => {
    const reported: unknown[] = [];
    let completed = false;
    const executor: ExecutorLike = {
      runBang: () => ({ completeBang: () => (completed = true) }),
      errorReporter: () => ({ report: (error: unknown) => void reported.push(error) }),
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

  it("a throw from the exceptions app passes ShowExceptions' failsafe", async () => {
    const boom = async (): Promise<RackResponse> => {
      throw new Error("boom");
    };
    const exceptionsApp = async (): Promise<RackResponse> => kernelThrow("warden", "denied");
    const env: RackEnv = { REQUEST_METHOD: "GET", PATH_INFO: "/" };
    expect(
      await kernelCatch("warden", () => new ShowExceptions(boom, exceptionsApp).call(env)),
    ).toBe("denied");
  });

  it("a throw from an interceptor passes DebugExceptions", async () => {
    const boom = async (): Promise<RackResponse> => {
      throw new Error("boom");
    };
    const mw = new DebugExceptions(boom, null, "default", [() => kernelThrow("warden", "x")]);
    const env: RackEnv = { REQUEST_METHOD: "GET", PATH_INFO: "/" };
    expect(await kernelCatch("warden", () => mw.call(env))).toBe("x");
  });

  it("a throw skips the Callbacks middleware's after callbacks", async () => {
    let after = 0;
    (Callbacks as typeof Callbacks & { resetCallbacks(name: string): void }).resetCallbacks("call");
    Callbacks.after(() => {
      after += 1;
    });
    try {
      const mw = new Callbacks(async () => kernelThrow("warden", 1));
      expect(await kernelCatch("warden", () => mw.call({}))).toBe(1);
      expect(after).toBe(0);
    } finally {
      (Callbacks as typeof Callbacks & { resetCallbacks(name: string): void }).resetCallbacks(
        "call",
      );
    }
  });

  it("a throw from an action passes a rescue_from Exception handler", async () => {
    let rescued = false;
    class ThrowingController extends Base {
      async index() {
        kernelThrow("warden", { scope: "admin" });
      }
    }
    ThrowingController.rescueFrom(Error, {
      with: () => {
        rescued = true;
      },
    });
    const request = new Request({ REQUEST_METHOD: "GET", PATH_INFO: "/", HTTP_HOST: "localhost" });
    const c = new ThrowingController();
    const result = await kernelCatch("warden", async () =>
      c.dispatch("index", request, await Response.new()),
    );
    expect(result).toEqual({ scope: "admin" });
    expect(rescued).toBe(false);
    expect(request.env["action_dispatch.show_detailed_exceptions"]).toBeUndefined();
  });
});
