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
  report(error: unknown, opts: { handled: boolean; source: string }): void;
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
    let returned: RackResponse | null = null;
    try {
      const response = await (rbProcCall(this.app, env) as Promise<RackResponse>);

      if (env["action_dispatch.report_exception"]) {
        const error = env["action_dispatch.exception"];
        this.executor.errorReporter().report(error, {
          handled: false,
          source: "application.action_dispatch",
        });
      }

      const parts = response as unknown[];
      parts.push(new BodyProxy(parts.pop() as RackResponse[2], () => state.completeBang()));
      returned = response;
      return returned;
    } catch (error) {
      if (throwDataP(error)) throw error;
      const request = new Request(env);
      const backtraceCleaner = request.getHeader("action_dispatch.backtrace_cleaner") as
        | BacktraceCleaner
        | null
        | undefined;
      const wrapper = new ExceptionWrapper(backtraceCleaner ?? null, error as Error);
      this.executor.errorReporter().report(wrapper.unwrappedException, {
        handled: false,
        source: "application.action_dispatch",
      });
      throw error;
    } finally {
      if (!returned) await state.completeBang();
    }
  }
}
