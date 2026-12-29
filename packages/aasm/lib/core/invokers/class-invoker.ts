import {
  Method,
  rbIseqParameters,
  rbObjMethod,
  rbProcArity,
} from "@blazetrails/ruby-compat/method";
import { rbModMethodDefined, rbObjIsProc } from "@blazetrails/ruby-compat/object";
import { keywordSplat } from "@blazetrails/ruby-compat/keyword-splat";
import { BaseInvoker } from "./base-invoker.js";

interface Callable {
  call(): unknown;
}

export class ClassInvoker extends BaseInvoker {
  /** @noRailsEquivalent PERMANENT */
  declare readonly subject: new (...args: unknown[]) => Callable;
  private _instance?: Callable;
  private _arity?: number;

  override mayInvoke(): boolean {
    return (
      typeof this.subject === "function" &&
      !rbObjIsProc(this.subject) &&
      rbModMethodDefined(this.subject, "call")
    );
  }

  override logFailure(): unknown[] {
    if (
      rbModMethodDefined(Method, "sourceLocation") &&
      rbObjMethod(this.instance(), "call").sourceLocation() !== null
    ) {
      return this.logSourceLocation();
    }
    return this.logMethodInfo();
  }

  /** @returnsUnknown PERMANENT */
  override invokeSubject(): unknown {
    return (this.result = this.instance().call());
  }

  /** @internal */
  private logSourceLocation(): unknown[] {
    this.failures.push(rbObjMethod(this.instance(), "call").sourceLocation()!.join("#"));
    return this.failures;
  }

  /** @internal */
  private logMethodInfo(): unknown[] {
    this.failures.push(rbObjMethod(this.instance(), "call"));
    return this.failures;
  }

  /** @internal */
  private instance(): Callable {
    return (this._instance ??= this.retrieveInstance());
  }

  /** @internal */
  private retrieveInstance(): Callable {
    if (this.subjectArity() === 0) return new this.subject();
    if (this.subjectArity() === 1) return new this.subject(this.record);

    if (this.isKeywordArguments()) {
      return this.instanceWithKeywordArgs();
    } else if (this.subjectArity() < 0) {
      return new this.subject(this.record, ...this.args);
    } else {
      return this.instanceWithFixedArity();
    }
  }

  /** @internal */
  private isKeywordArguments(): boolean {
    const params = rbIseqParameters(this.subject);
    return params.some(([type]) => [":key", ":keyreq"].includes(type));
  }

  /** @internal */
  private instanceWithKeywordArgs(): Callable {
    const [positionalArgs, keywordArgs] = this.parseArguments();

    if (keywordArgs === null) {
      return new this.subject(this.record, ...positionalArgs);
    } else {
      return new this.subject(
        ...this._padPositionalArgs(
          [this.record, ...positionalArgs],
          rbIseqParameters(this.subject),
        ),
        ...keywordSplat(keywordArgs),
      );
    }
  }

  /** @internal */
  private instanceWithFixedArity(): Callable {
    return new this.subject(this.record, ...this.args.slice(0, this.subjectArity() - 1));
  }

  /** @internal */
  private subjectArity(): number {
    return (this._arity ??= rbProcArity(this.subject));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ClassInvoker, null, "AASM::Core::Invokers::ClassInvoker"]]);
