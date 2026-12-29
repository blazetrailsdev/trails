import {
  Method,
  rbIseqParameters,
  rbProcArity,
  rbProcLocation,
} from "@blazetrails/ruby-compat/method";
import { rbModMethodDefined, rbObjIsProc } from "@blazetrails/ruby-compat/object";
import { keywordSplat } from "@blazetrails/ruby-compat/keyword-splat";
import { BaseInvoker } from "./base-invoker.js";

type AnyFunction = (...args: unknown[]) => unknown;

export class ProcInvoker extends BaseInvoker {
  /** @noRailsEquivalent PERMANENT */
  declare readonly subject: AnyFunction;

  override mayInvoke(): boolean {
    return rbObjIsProc(this.subject);
  }

  override logFailure(): unknown[] {
    if (rbModMethodDefined(Method, "sourceLocation") && rbProcLocation(this.subject) !== null) {
      return this.logSourceLocation();
    }
    return this.logProcInfo();
  }

  /** @returnsUnknown PERMANENT */
  override invokeSubject(): unknown {
    const arity = rbProcArity(this.subject);
    return (this.result = this.isSupportParameters()
      ? this.execProc(this.parametersToArity())
      : this.execProc(arity));
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _parameters(): ([string] | [string, string])[] {
    const parameters = rbIseqParameters(this.subject);
    const type = parameters[0]?.[0];
    if (type === ":rest") return parameters;
    return type?.startsWith(":key") ? [] : parameters.slice(1);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _instanceExec(...args: unknown[]): unknown {
    return this.subject.call(this.record, this.record, ...args);
  }

  /** @internal */
  private isSupportParameters(): boolean {
    return typeof this.subject === "function";
  }

  /** @internal */
  private isKeywordArguments(): boolean {
    if (!this.isSupportParameters()) return false;
    return this._parameters().some(([type]) => [":key", ":keyreq"].includes(type));
  }

  /** @internal */
  private execProcWithKeywordArgs(parametersSize: number): unknown {
    const [positionalArgs, keywordArgs] = this.parseArguments();

    if (keywordArgs === null) {
      if (parametersSize < 0) {
        return this._instanceExec(...positionalArgs);
      } else {
        return this._instanceExec(...positionalArgs.slice(0, parametersSize));
      }
    } else {
      if (parametersSize < 0) {
        return this._instanceExec(
          ...this._padPositionalArgs(positionalArgs, this._parameters()),
          ...keywordSplat(keywordArgs),
        );
      } else {
        return this._instanceExec(
          ...this._padPositionalArgs(positionalArgs.slice(0, parametersSize), this._parameters()),
          ...keywordSplat(keywordArgs),
        );
      }
    }
  }

  /** @internal */
  private execProc(parametersSize: number): unknown {
    if (parametersSize === 0 && !this.isKeywordArguments()) return this._instanceExec();

    if (this.isKeywordArguments()) {
      return this.execProcWithKeywordArgs(parametersSize);
    } else if (parametersSize < 0) {
      return this._instanceExec(...this.args);
    } else {
      return this._instanceExec(...this.args.slice(0, parametersSize));
    }
  }

  /** @internal */
  private logSourceLocation(): unknown[] {
    this.failures.push(rbProcLocation(this.subject)!.join("#"));
    return this.failures;
  }

  /** @internal */
  private logProcInfo(): unknown[] {
    this.failures.push(this.subject);
    return this.failures;
  }

  /** @internal */
  private parametersToArity(): number {
    return this._parameters().reduce((memo, parameter) => {
      switch (parameter[0]) {
        case ":key":
        case ":keyreq":
          return memo;
        case ":rest":
          return memo > 0 ? -memo : -1;
        default:
          return memo + 1;
      }
    }, 0);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ProcInvoker, null, "AASM::Core::Invokers::ProcInvoker"]]);
