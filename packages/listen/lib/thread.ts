import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";

import { logger } from "./logger.js";

export const Thread = {
  async rescueAndLog<A extends unknown[]>(
    methodName: string,
    ...argsAndBlock: [...args: A, block: (...args: A) => unknown]
  ): Promise<unknown> {
    const block = argsAndBlock.pop() as (...args: A) => unknown;
    try {
      return await block(...(argsAndBlock as unknown as A));
    } catch (exception) {
      if (!(exception instanceof Error)) throw exception;
      return Thread._logException(exception, methodName);
    }
  },

  /** @internal */
  _logException(exception: Error, threadName: string): void {
    const completeBacktrace = excBacktrace(exception) ?? [];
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
