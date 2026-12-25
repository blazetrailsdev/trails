import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Method, rbIseqMinMaxArity, rbProcArity } from "@blazetrails/ruby-compat/method";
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
      if (typeof member === "function" && rbIseqMinMaxArity(member as Block)[1] === 1) args = [];
      return rbFSend(object, method, ...args, block);
    } else if (typeof method === "function") {
      args = [object, ...args];
      const arity = rbProcArity(method);
      if (block !== null && arity !== 0) {
        if (arity === 1 || arity === 2) {
          args = [...args.slice(0, arity - 1), block];
        } else {
          args = [...args, block];
        }
      } else if (arity === 0 || arity === 1) {
        args = args.slice(0, arity);
      }
      return method(...(args as unknown[]));
    } else if (method instanceof Method) {
      args = [object, ...args];
      const arity = method.arity();
      if ([0, 1].includes(arity)) args = args.slice(0, arity);
      return method.call(...args, ...(block === null ? [] : [block]));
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
    if (typeof method === "function" || method instanceof Method) {
      const callable = method instanceof Method ? method : new Method(undefined, "call", method);
      const arity = callable.arity();
      if (arity === 0) return callable.call();
      if (arity === 1) return callable.call(object);
      if (arity === -1) return callable.call(object, ...eventArgs);
      if (arity > 1) return callable.call(object, ...eventArgs.slice(0, arity - 1));
      return callable.call(object, ...eventArgs);
    } else {
      return EvalHelpers.evaluateMethod(object, method);
    }
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EvalHelpers, null, "StateMachines::EvalHelpers"]]);
