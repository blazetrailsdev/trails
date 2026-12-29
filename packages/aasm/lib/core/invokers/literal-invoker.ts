import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import {
  isPlainHash,
  rbFSend,
  rbInspect,
  rbObjClass,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { keywordSplat } from "@blazetrails/ruby-compat/keyword-splat";
import { BaseInvoker } from "./base-invoker.js";

export class LiteralInvoker extends BaseInvoker {
  /** @noRailsEquivalent PERMANENT */
  declare readonly subject: string;
  private _arity?: number;

  override mayInvoke(): boolean {
    return typeof this.subject === "string";
  }

  override logFailure(): unknown[] {
    this.failures.push(this.subject);
    return this.failures;
  }

  /** @returnsUnknown PERMANENT */
  override invokeSubject(): unknown {
    return (this.result = this.execSubject());
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  private subjectArity(): number {
    if (typeof (this.record as Record<string, unknown>)[this.subject] !== "function") return 0;
    return (this._arity ??= rbObjMethod(this.record, this.subject).arity());
  }

  /** @internal */
  private execSubject(): unknown {
    this.ensureMethodExists();
    if (this.subjectArity() === 0) return this.simpleInvoke();
    return this.invokeWithArguments();
  }

  /** @internal */
  private ensureMethodExists(): void {
    if (!rbObjRespondTo(this.record, this.subject)) {
      const [klass, message] = this.recordError();
      throw new klass(message);
    }
  }

  /** @internal */
  private simpleInvoke(): unknown {
    return rbFSend(this.record, this.subject);
  }

  /** @internal */
  private invokeWithArguments(): unknown {
    if (this.isKeywordArguments()) {
      return this.instanceWithKeywordArgs();
    } else if (this.subjectArity() < 0) {
      return this.invokeWithVariableArity();
    } else {
      return this.invokeWithFixedArity();
    }
  }

  /** @internal */
  private isKeywordArguments(): boolean {
    const params = rbObjMethod(this.record, this.subject).parameters();
    return params.some(([type]) => [":key", ":keyreq"].includes(type));
  }

  /** @internal */
  private instanceWithKeywordArgs(): unknown {
    const [positionalArgs, keywordArgs] = this.parseArguments();

    if (keywordArgs === null) {
      return rbFSend(this.record, this.subject, ...positionalArgs);
    } else {
      return rbFSend(
        this.record,
        this.subject,
        ...this._padPositionalArgs(
          positionalArgs,
          rbObjMethod(this.record, this.subject).parameters(),
        ),
        ...keywordSplat(keywordArgs),
      );
    }
  }

  /** @internal */
  private invokeWithVariableArity(): unknown {
    return rbFSend(this.record, this.subject, ...this.args);
  }

  /** @internal */
  private invokeWithFixedArity(): unknown {
    const reqArgs = this.args.slice(0, this.subjectArity());
    if (isPlainHash(reqArgs[0])) {
      return rbFSend(this.record, this.subject, ...keywordSplat(reqArgs[0]));
    } else {
      return rbFSend(this.record, this.subject, ...reqArgs);
    }
  }

  /** @internal */
  private recordError(): [typeof NoMethodError, string] {
    return [
      NoMethodError,
      "NoMethodError: undefined method " +
        `\`${this.subject}' for ${rbInspect(this.record)}:${rbInspect(rbObjClass(this.record))}`,
    ];
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LiteralInvoker, null, "AASM::Core::Invokers::LiteralInvoker"]]);
