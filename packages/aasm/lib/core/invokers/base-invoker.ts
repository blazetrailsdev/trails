import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { isPlainHash, rtest } from "@blazetrails/ruby-compat/object";

export class BaseInvoker {
  failures: unknown[];
  /** @returnsUnknown PERMANENT */
  readonly subject: unknown;
  readonly record: object;
  readonly args: readonly unknown[];
  /** @returnsUnknown PERMANENT */
  result: unknown;

  constructor(subject: unknown, record: object, args: readonly unknown[]) {
    this.subject = subject;
    this.record = record;
    this.args = args;
    this.result = false;
    this.failures = [];
  }

  withFailures(failuresBuffer: unknown[]): this {
    this.failures = failuresBuffer;
    return this;
  }

  /**
   * @inventedArm if — PERMANENT
   * @returnsUnknown PERMANENT
   */
  invoke(): unknown {
    if (!this.mayInvoke()) return null;
    const finish = (result: unknown): unknown => {
      this.result = result;
      if (!rtest(result)) this.logFailure();
      return this.result;
    };
    const invoked = this.invokeSubject();
    return invoked instanceof Promise ? invoked.then(finish) : finish(invoked);
  }

  mayInvoke(): boolean {
    throw new NoMethodError('"#may_invoke?" is not implemented');
  }

  logFailure(): unknown[] {
    throw new NoMethodError('"#log_failure" is not implemented');
  }

  /** @returnsUnknown PERMANENT */
  invokeSubject(): unknown {
    throw new NoMethodError('"#invoke_subject" is not implemented');
  }

  parseArguments(): [readonly unknown[], object | null] {
    const last = this.args.at(-1);
    if (isPlainHash(last)) {
      return [this.args.slice(0, -1), last];
    } else {
      return [this.args, null];
    }
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  protected _padPositionalArgs(
    positionalArgs: readonly unknown[],
    parameters: readonly (readonly [string] | readonly [string, string])[],
  ): unknown[] {
    const slots = parameters.filter(([type]) => type === ":req" || type === ":opt").length;
    return Array.from(
      { length: Math.max(slots, positionalArgs.length) },
      (_, i) => positionalArgs[i],
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => BaseInvoker, null, "AASM::Core::Invokers::BaseInvoker"]]);
