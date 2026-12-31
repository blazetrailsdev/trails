import type { Time } from "@blazetrails/date";
import { puts } from "@blazetrails/ruby-compat/io";
import { camelized, rbFSend, rbModName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";

export class Subscriber {
  static call(
    name: string,
    start: Time | number,
    ending: Time | number,
    transactionId: string,
    payload: Record<string, unknown>,
  ): unknown {
    return new this(name, start, ending, transactionId, payload).update();
  }

  /** @internal */
  protected _name: string;
  /** @internal */
  protected _start: Time | number;
  /** @internal */
  protected _ending: Time | number;
  /** @internal */
  protected _payload: Record<string, unknown>;
  /** @internal */
  protected _duration: number;
  /** @internal */
  protected _transactionId: string;

  constructor(
    name: string,
    start: Time | number,
    ending: Time | number,
    transactionId: string,
    payload: Record<string, unknown>,
  ) {
    this._name = name;
    this._start = start;
    this._ending = ending;
    this._payload = payload;
    this._duration =
      typeof ending === "number"
        ? ending - (start as number)
        : (ending.minus(start as Time) as number);
    this._transactionId = transactionId;
  }

  updateTimer(_metric: string): unknown {
    throw new RuntimeError("not implemented");
  }

  updateCounter(_metric: string): unknown {
    throw new RuntimeError("not implemented");
  }

  update(): unknown {
    const operationType = this._name.split(".")[0];
    const methodName = `update_${operationType}_metrics`;

    if (rbObjRespondTo(this, camelized(methodName))) {
      return rbFSend(this, camelized(methodName));
    } else {
      return puts.call(
        stdout,
        `Could not update ${operationType} metrics as ${rbModName(this.constructor)} ` +
          `did not respond to \`${methodName}\``,
      );
    }
  }

  updateFeatureOperationMetrics(): unknown {
    const featureName = this._payload.feature_name;
    const operation = this.stripTrailingQuestionMark(this._payload.operation as string);
    const result = this._payload.result;

    this.updateTimer(`flipper.feature_operation.${operation}`);

    if (this._payload.operation === "enabled?") {
      const namespace =
        this._payload.instance != null ? `flipper.${this._payload.instance as string}` : "flipper";
      const metricName =
        result != null && result !== false
          ? `${namespace}.feature.${featureName as string}.enabled`
          : `${namespace}.feature.${featureName as string}.disabled`;

      return this.updateCounter(metricName);
    }
    return null;
  }

  updateAdapterOperationMetrics(): unknown {
    const adapterName = this._payload.adapter_name;
    const operation = this._payload.operation;

    return this.updateTimer(`flipper.adapter.${adapterName as string}.${operation as string}`);
  }

  updatePollerMetrics(): void {}

  updateSynchronizerCallMetrics(): void {}

  updateSynchronizerExceptionMetrics(): void {}

  updateSynchronizerStaleMetrics(): void {}

  updateTelemetryErrorMetrics(): void {}

  updateTelemetryRetryMetrics(): void {}

  static readonly QUESTION_MARK = "?";

  stripTrailingQuestionMark(operation: string): string {
    return chomp(operation, Subscriber.QUESTION_MARK);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Subscriber, null, "Flipper::Instrumentation::Subscriber"]]);
