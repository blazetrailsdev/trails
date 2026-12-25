import { rbFArray } from "@blazetrails/ruby-compat/array";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbProcArity } from "@blazetrails/ruby-compat/method";
import { isPlainHash, rtest } from "@blazetrails/ruby-compat/object";
import {
  Branch,
  GUARD_KEYS,
  splitConditions,
  type BranchConditions,
  type Query,
} from "./branch.js";
import { EvalHelpers, type Block, type Callable } from "./eval-helpers.js";
import type { StateName } from "./namespaces.js";

/** @noRailsEquivalent PERMANENT */
export type CallbackType = "before" | "after" | "around" | "failure";

/** @noRailsEquivalent PERMANENT */
export type Terminator = (result: unknown) => unknown;

interface CallbackConditions extends BranchConditions {
  do?: Callable | readonly Callable[] | null;
  bindToObject?: boolean | null;
  terminator?: Terminator | null;
}

type AnyFunction = (this: unknown, ...args: unknown[]) => unknown;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Callback extends Included<typeof EvalHelpers> {}

export class Callback {
  static bindToObject: boolean | null = null;
  static terminator: Terminator | null = null;

  type: CallbackType;
  readonly terminator: Terminator | null;
  readonly branch: Branch;
  private _methods: readonly Callable[];
  private _boundMethods = new Map<Callable, Callable>();

  get callables(): readonly Callable[] {
    return this._methods;
  }

  /** @missingRailsArgs new — PERMANENT */
  constructor(type: CallbackType, ...args: unknown[] | [...unknown[], AnyFunction]) {
    this.type = type;
    if (!["before", "after", "around", "failure"].includes(type)) {
      throw new ArgumentError("Type must be :before, :after, :around, or :failure");
    }

    const block = typeof args.at(-1) === "function" ? (args.pop() as Callable) : null;
    const last = args.at(-1);
    const [requirements, given] = splitConditions<CallbackConditions>(
      isPlainHash(last) || last instanceof Map ? (args.pop() as object) : {},
      null,
      [...GUARD_KEYS, "on", "exceptOn", "do", "bindToObject", "terminator"],
    );
    const { do: methods, ...options } = given;
    this._methods = (args as Callable[]).concat(rbFArray(methods ?? null) as Callable[]);
    if (block !== null) this._methods = [...this._methods, block];
    if (!this._methods.some((method) => rtest(method))) {
      throw new ArgumentError("Method(s) for callback must be specified");
    }

    const klass = this.constructor as typeof Callback;
    const { bindToObject, terminator, ...conditions } = {
      bindToObject: klass.bindToObject,
      terminator: klass.terminator,
      ...options,
    };

    for (const method of this._methods) {
      if (rtest(bindToObject) && typeof method === "function" && !this._boundMethods.has(method)) {
        this._boundMethods.set(method, this.boundMethod(method as AnyFunction));
      }
    }
    Object.freeze(this._methods);
    this.terminator = terminator ?? null;
    this.branch = new Branch(requirements, conditions);
  }

  get knownStates(): readonly StateName[] {
    return this.branch.knownStates;
  }

  async call(
    object: object,
    context: Query = {},
    args: readonly unknown[] = [],
    block: Block | null = null,
  ): Promise<boolean> {
    if (await this.branch.matches(object, context)) {
      await this.runMethods(object, context, 0, args, block);
      return true;
    } else {
      return false;
    }
  }

  /** @internal */
  private async runMethods(
    object: object,
    context: Query = {},
    index = 0,
    args: readonly unknown[] = [],
    block: Block | null = null,
  ): Promise<unknown> {
    if (this.type === "around") {
      const currentMethod = this._methods[index];
      if (currentMethod !== undefined) {
        let yielded = false;
        await this.evaluateMethod(object, this.invoker(currentMethod), args, () => {
          yielded = true;
          return this.runMethods(object, context, index + 1, args, block);
        });

        if (!yielded) kernelThrow(":halt");
      } else if (block !== null) {
        return block();
      }
    } else {
      for (const method of this._methods) {
        const result = await this.evaluateMethod(object, this.invoker(method), args);
        if (this.terminator !== null && rtest(this.terminator(result))) kernelThrow(":halt");
      }
    }
    return null;
  }

  /** @internal */
  private invoker(method: Callable): Callable {
    return fetch(this._boundMethods, method, method);
  }

  /** @internal */
  private boundMethod(block: AnyFunction): AnyFunction {
    const type = this.type;
    let arity = rbProcArity(block);
    if (arity >= 0) arity += 1;
    if (arity === 1 && type === "around") arity += 1;

    const method = (object: unknown, ...args: unknown[]): unknown => block.apply(object, args);
    Object.defineProperty(method, "length", { value: Math.max(arity, 0) });
    return method;
  }
}
include(Callback, EvalHelpers);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Callback, null, "StateMachines::Callback"]]);
