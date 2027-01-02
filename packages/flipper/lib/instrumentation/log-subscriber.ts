import "../constants.log-subscriber.generated.js";
import {
  LogSubscriber as BaseLogSubscriber,
  type BroadcastLogger,
  type Logger,
  type NotificationEvent as Event,
} from "@blazetrails/activesupport";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Flipper } from "../flipper.js";

export class LogSubscriber extends BaseLogSubscriber {
  featureOperation(event: Event): boolean | null {
    if (!this.logger!.isDebug()) return null;

    const featureName = event.payload.feature_name as string;
    const gateName = event.payload.gate_name as string | undefined;
    const operation = event.payload.operation as string;
    const result = event.payload.result;

    const instance = event.payload.instance as string | undefined;
    const prefix = instance != null ? `Flipper[${instance}]` : "Flipper";
    const description = `${prefix} feature(${featureName}) ${operation} ${rbInspect(result)}`;

    let details = Object.hasOwn(event.payload, "actors")
      ? `actors=${rbInspect(event.payload.actors)}`
      : `thing=${rbInspect(event.payload.thing)}`;

    if (gateName != null) details += ` gate_name=${gateName}`;

    const name = format("%s (%.1fms)", description, event.duration);
    return this.debug(`  ${this._colorName(name)}  [ ${details} ]`);
  }

  adapterOperation(event: Event): boolean | null {
    if (!this.logger!.isDebug()) return null;

    const featureName = event.payload.feature_name as string | undefined;
    const adapterName = event.payload.adapter_name as string;
    const operation = event.payload.operation as string;
    const result = event.payload.result;

    let description = "Flipper ";
    if (featureName != null) description += `feature(${featureName}) `;
    description += `adapter(${adapterName}) `;
    description += `${operation} `;

    const details = `result=${rbInspect(result)}`;

    const name = format("%s (%.1fms)", description, event.duration);
    return this.debug(`  ${this._colorName(name)}  [ ${details} ]`);
  }

  override get logger(): Logger | BroadcastLogger | null {
    return (this.constructor as typeof LogSubscriber).logger;
  }

  static attach(): string[] {
    return this.attachTo(Flipper.InstrumentationNamespace);
  }

  static detach(): void {
    if (rbObjRespondTo(this, "detachFrom")) this.detachFrom(Flipper.InstrumentationNamespace);
  }

  /** @internal */
  private static readonly COLOR_OPTIONS = Object.freeze({ bold: true });

  /** @internal */
  private _colorName(name: string): string {
    return this.color(name, LogSubscriber.CYAN, LogSubscriber.COLOR_OPTIONS);
  }
}

LogSubscriber.attach();
