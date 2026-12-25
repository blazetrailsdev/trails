import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Method } from "@blazetrails/ruby-compat/method";
import { rbFSend } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export type Callable = string | Method | ((this: any, ...args: any[]) => unknown); // eslint-disable-line @typescript-eslint/no-explicit-any

/** @noRailsEquivalent PERMANENT */
export type Block = () => unknown;

export const EvalHelpers = {
  evaluateMethod(
    object: object,
    method: Callable,
    args: readonly unknown[] = [],
    block: Block | null = null,
  ): unknown {
    if (typeof method === "string") {
      const member = (object as Record<string, unknown>)[method];
      if (typeof member !== "function" && method in object) args = [];
      if (block === null) return rbFSend(object, method, ...args);
      if (typeof member === "function" && member.length === 1) args = [];
      return rbFSend(object, method, ...args, block);
    } else if (typeof method === "function") {
      args = [object, ...args];
      if (block !== null) {
        if (method.length === 1 || method.length === 2) {
          args = [...args.slice(0, method.length - 1), block];
        } else {
          args = [...args, block];
        }
      }
      return method(...(args as unknown[]));
    } else if (method instanceof Method) {
      return method.call(object, ...args, ...(block === null ? [] : [block]));
    } else {
      throw new ArgumentError(
        "Methods must be a symbol denoting the method to call, a block to be invoked, or a string to be evaluated",
      );
    }
  },

  evaluateMethodWithEventArgs(
    object: object,
    method: Callable,
    eventArgs: readonly unknown[] = [],
  ): unknown {
    if (typeof method === "function") {
      return method.call(undefined, object, ...eventArgs);
    } else if (method instanceof Method) {
      return method.call(object, ...eventArgs);
    } else {
      return EvalHelpers.evaluateMethod(object, method);
    }
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EvalHelpers, null, "StateMachines::EvalHelpers"]]);
