import { rtest } from "@blazetrails/ruby-compat/object";
import { _inOrder } from "../in-order.js";
import { ClassInvoker } from "./invokers/class-invoker.js";
import { LiteralInvoker } from "./invokers/literal-invoker.js";
import { ProcInvoker } from "./invokers/proc-invoker.js";

/** @noRailsEquivalent PERMANENT */
export interface InvokerOptions {
  guard?: boolean;
  unless?: boolean;
}

export class Invoker {
  static readonly DEFAULT_RETURN_VALUE = true;

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  protected readonly subject: unknown;
  /** @internal */
  protected readonly record: object;
  /** @internal */
  protected readonly args: readonly unknown[];
  /** @internal */
  protected options: InvokerOptions;
  /** @internal */
  protected failures: unknown[];
  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  protected defaultReturnValue: unknown;
  private _procInvoker?: ProcInvoker;
  private _classInvoker?: ClassInvoker;
  private _literalInvoker?: LiteralInvoker;

  constructor(subject: unknown, record: object, args: readonly unknown[]) {
    this.subject = subject;
    this.record = record;
    this.args = args;
    this.options = {};
    this.failures = [];
    this.defaultReturnValue = Invoker.DEFAULT_RETURN_VALUE;
  }

  withOptions(options: InvokerOptions): this {
    this.options = options;
    return this;
  }

  withFailures(failures: unknown[]): this {
    this.failures = failures;
    return this;
  }

  withDefaultReturnValue(value: unknown): this {
    this.defaultReturnValue = value;
    return this;
  }

  /** @returnsUnknown PERMANENT */
  invoke(): unknown {
    if (Array.isArray(this.subject)) return this.invokeArray();
    if (this.literalInvoker().mayInvoke()) return this.literalInvoker().invoke();
    if (this.procInvoker().mayInvoke()) return this.procInvoker().invoke();
    if (this.classInvoker().mayInvoke()) return this.classInvoker().invoke();
    return this.defaultReturnValue;
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  private invokeArray(): unknown {
    const subject = this.subject as readonly unknown[];
    if (this.options.guard) {
      return _inOrder(subject, (item) => {
        const result = this.subInvoke(item);
        return result instanceof Promise ? result.then(rtest) : rtest(result);
      });
    }
    if (this.options.unless) {
      return _inOrder(subject, (item) => {
        const result = this.subInvoke(item);
        return result instanceof Promise ? result.then((value) => !rtest(value)) : !rtest(result);
      });
    }
    const results: unknown[] = [];
    const push = (result: unknown): void => {
      results.push(result);
    };
    const mapped = _inOrder(subject, (item) => {
      const result = this.subInvoke(item);
      return result instanceof Promise ? result.then(push) : push(result);
    });
    return mapped instanceof Promise ? mapped.then(() => results) : results;
  }

  /** @internal */
  private subInvoke(newSubject: unknown): unknown {
    return new (this.constructor as typeof Invoker)(newSubject, this.record, this.args)
      .withFailures(this.failures)
      .withOptions(this.options)
      .invoke();
  }

  /** @internal */
  private procInvoker(): ProcInvoker {
    return (this._procInvoker ??= new ProcInvoker(
      this.subject,
      this.record,
      this.args,
    ).withFailures(this.failures));
  }

  /** @internal */
  private classInvoker(): ClassInvoker {
    return (this._classInvoker ??= new ClassInvoker(
      this.subject,
      this.record,
      this.args,
    ).withFailures(this.failures));
  }

  /** @internal */
  private literalInvoker(): LiteralInvoker {
    return (this._literalInvoker ??= new LiteralInvoker(
      this.subject,
      this.record,
      this.args,
    ).withFailures(this.failures));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Invoker, null, "AASM::Core::Invoker"]]);
