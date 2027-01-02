import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { BodyProxy } from "@blazetrails/rack";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import type { BacktraceCleaner } from "@blazetrails/activesupport";
import { Request } from "../http/request.js";
import { ExceptionWrapper } from "./exception-wrapper.js";

export interface ExecutorState {
  completeBang(): unknown;
}

export interface ErrorReporterLike {
  report(error: unknown, opts: { handled: boolean; source: string }): void | null | Promise<null>;
}

export interface ExecutorLike {
  runBang(opts?: { reset?: boolean }): ExecutorState | PromiseLike<ExecutorState>;
  errorReporter(): ErrorReporterLike;
}

export class Executor {
  private app: RackApp | { call: RackApp };
  private executor: ExecutorLike;

  constructor(app: RackApp | { call: RackApp }, executor: ExecutorLike) {
    this.app = app;
    this.executor = executor;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const state = await this.executor.runBang({ reset: true });
    const responseFinished = env["rack.response_finished"] as unknown[] | null | undefined;
    if (responseFinished) {
      responseFinished.push(() => state.completeBang());
    }

    let returned = false;
    try {
      const response = await (rbProcCall(this.app, env) as Promise<RackResponse>);

      if (env["action_dispatch.report_exception"]) {
        const error = env["action_dispatch.exception"];
        await this.executor.errorReporter().report(error, {
          handled: false,
          source: "application.action_dispatch",
        });
      }

      if (!responseFinished) {
        const parts = response as unknown[];
        parts.push(new BodyProxy(parts.pop() as RackResponse[2], () => state.completeBang()));
      }
      returned = true;
      return response;
    } catch (error) {
      if (throwDataP(error)) throw error;
      const request = new Request(env);
      const backtraceCleaner = request.getHeader("action_dispatch.backtrace_cleaner") as
        BacktraceCleaner | null | undefined;
      const wrapper = new ExceptionWrapper(backtraceCleaner ?? null, error as Error);
      await this.executor.errorReporter().report(wrapper.unwrappedException, {
        handled: false,
        source: "application.action_dispatch",
      });
      throw error;
    } finally {
      if (!returned && !responseFinished) {
        await state.completeBang();
      }
    }
  }
}
