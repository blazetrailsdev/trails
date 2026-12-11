import { block as rbBlock, type Block, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { excBacktrace, rbFCaller } from "@blazetrails/ruby-compat/backtrace-location";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Thread as RubyThread } from "@blazetrails/ruby-compat/thread";

import { logger } from "./logger.js";

export const Thread = {
  new(name: string, block: () => unknown): RubyThread {
    const threadName = `listen-${name}`;
    const callerStack = rbFCaller();

    const thread = new RubyThread(() =>
      Thread.rescueAndLog(threadName, { callerStack }, rbBlock(block)),
    );
    thread.name = threadName;
    return thread;
  },

  async rescueAndLog(
    methodName: string,
    ...argsAndBlock: unknown[] | [...unknown[], Block<unknown>]
  ): Promise<unknown> {
    const block = rbBlockGivenP(argsAndBlock.at(-1))
      ? (argsAndBlock.pop() as Block<unknown>)
      : null;
    const last = argsAndBlock.at(-1);
    let callerStack: string[] | null = null;
    if (last != null && typeof last === "object" && Object.hasOwn(last, "callerStack")) {
      callerStack = (argsAndBlock.pop() as { callerStack: string[] | null }).callerStack;
    }
    try {
      return await (block as unknown as (...args: unknown[]) => unknown)(...argsAndBlock);
    } catch (exception) {
      if (
        !(exception instanceof Error) ||
        (exception instanceof Exception && !(exception instanceof StandardError))
      ) {
        throw exception;
      }
      return Thread._logException(exception, methodName, callerStack);
    }
  },

  /** @internal */
  _logException(exception: Error, threadName: string, callerStack: string[] | null = null): void {
    const completeBacktrace =
      callerStack != null
        ? [...(excBacktrace(exception) ?? []), "--- Thread.new ---", ...callerStack]
        : (excBacktrace(exception) ?? []);
    const message = `Exception rescued in ${threadName}:\n${Thread._exceptionWithCauses(exception)}\n${completeBacktrace.join("\n")}`;
    logger().error(message);
  },

  /** @internal */
  _exceptionWithCauses(exception: Error): string {
    let result = `${rbModName(rbObjClass(exception))}: ${exception.message}`;
    if (exception.cause != null) {
      result += "\n";
      result += "--- Caused by: ---\n";
      result += Thread._exceptionWithCauses(exception.cause as Error);
    }
    return result;
  },
};
