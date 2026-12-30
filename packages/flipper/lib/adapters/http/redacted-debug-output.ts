import "../../constants.http-redacted-debug-output.generated.js";
import type { HttpDebugOutput } from "@blazetrails/ruby-compat/http-adapter";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbRegSUnion } from "@blazetrails/ruby-compat/regexp";

export class RedactedDebugOutput {
  static readonly SENSITIVE_HEADERS = Object.freeze(["flipper-cloud-token", "authorization"]);

  static readonly REDACTED = "[REDACTED]";

  static readonly PATTERN = new RegExp(
    "((?:" +
      rbRegSUnion(...this.SENSITIVE_HEADERS).source +
      "):[ \\t]*)" +
      '(?:\\\\[^rn]|[^\\r\\n"\\\\])*',
    "gi",
  );

  static wrap(output: HttpDebugOutput | null): RedactedDebugOutput | null {
    if (output == null || output instanceof this) return output;
    return new this(output);
  }

  static redact<T>(message: T): T | string {
    if (typeof message !== "string") return message;
    return message.replace(this.PATTERN, (_match, $1: string) => `${$1}${this.REDACTED}`);
  }

  /** @internal */
  readonly _output: HttpDebugOutput;

  constructor(output: HttpDebugOutput) {
    this._output = output;
  }

  /** @noRailsEquivalent PERMANENT */
  write(message: string): this {
    this._output.write((this.constructor as typeof RedactedDebugOutput).redact(message));
    return this;
  }

  /** @internal */
  methodMissing(name: string, ...args: unknown[] | [...unknown[], () => unknown]): unknown {
    if (rbObjRespondTo(this._output, name)) {
      return rbFSend(this._output, name, ...args);
    } else {
      return rbCallSuper(this, RedactedDebugOutput.prototype.methodMissing, name, ...args);
    }
  }

  /** @internal */
  respondToMissing(name: string, includePrivate = false): boolean {
    return (
      rbObjRespondTo(this._output, name) ||
      rbCallSuper(this, RedactedDebugOutput.prototype.respondToMissing, name, includePrivate) ===
        true
    );
  }
}

methodMissingPrototype(RedactedDebugOutput, { delegate: (receiver) => receiver._output });
