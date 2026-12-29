import { ExceptionWrapper } from "@blazetrails/actionpack";
import {
  LogSubscriber,
  presence,
  type BroadcastLogger,
  type Logger,
  type NotificationEvent as Event,
} from "@blazetrails/activesupport";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbFSend, rbObjAsString, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Lograge } from "../namespaces.js";

type Payload = Record<string, unknown>;

type Data = Record<string, unknown>;

export class Base extends LogSubscriber {
  override get logger(): Logger | BroadcastLogger | null {
    return (presence(Lograge.logger) as Logger | BroadcastLogger | null) ?? super.logger;
  }

  /** @internal */
  protected processMainEvent(event: Event): void {
    if (Lograge.isIgnore(event)) return;

    const payload = event.payload;
    let data = this.extractRequest(event, payload);
    data = this.beforeFormat(data, payload);
    const formattedMessage = Lograge.formatter!.call(data);
    rbFSend(this.logger, Lograge.logLevel, formattedMessage);
  }

  /** @internal */
  protected extractRequest(event: Event, payload: Payload): Data {
    const data = this.initialData(payload);
    Object.assign(data, this.extractStatus(payload));
    Object.assign(data, this.extractAllocations(event));
    Object.assign(data, this.extractRuntimes(event, payload));
    Object.assign(data, this.extractLocation());
    Object.assign(data, this.extractUnpermittedParams());
    return this.mergeOptions(data, this.customOptions(event));
  }

  /** @internal */
  protected initialData(..._arg: unknown[]): Data {
    return {};
  }

  /** @internal */
  protected extractRuntimes(..._arg: unknown[]): Data {
    return {};
  }

  /** @internal */
  protected extractLocation(..._arg: unknown[]): Data {
    return {};
  }

  /** @internal */
  protected extractUnpermittedParams(..._arg: unknown[]): Data {
    return {};
  }

  /** @internal */
  protected extractStatus(payload: Payload): Data {
    const status = payload.status;
    const error = payload.exception;
    if (status != null && status !== false) {
      return { status: toI(status) };
    } else if (error != null && error !== false) {
      const [exception, message] = error as [string, unknown];
      return {
        status: this.getErrorStatusCode(exception),
        error: `${exception}: ${rbObjAsString(message)}`,
      };
    } else {
      return { status: this.defaultStatus() };
    }
  }

  /** @internal */
  protected defaultStatus(): number {
    return 0;
  }

  /** @internal */
  protected getErrorStatusCode(exceptionClassName: string): number {
    return ExceptionWrapper.statusCodeForException(exceptionClassName);
  }

  /** @internal */
  protected extractAllocations(event: Event): Data {
    const allocations = rbObjRespondTo(event, "allocations") ? event.allocations : null;
    if (allocations != null) {
      return { allocations };
    } else {
      return {};
    }
  }

  /** @internal */
  protected customOptions(event: Event): Data {
    const customOptions = Lograge.customOptions(event);
    const options = rtest(customOptions) ? customOptions : {};
    const { customPayload } = event.payload;
    return this.mergeOptions(
      rbObjDup(options),
      rtest(customPayload) ? (customPayload as Data) : {},
    );
  }

  /** @internal */
  protected mergeOptions(data: Data, options: Data): Data {
    for (const [key, value] of Object.entries(options)) {
      hashAset(data, this.existingKey(data, key), value);
    }
    return data;
  }

  /** @internal */
  protected existingKey(data: Data, key: string): string {
    if (Object.hasOwn(data, key)) return key;

    const counterpart = key.startsWith(":") ? key.slice(1) : `:${key}`;
    return Object.hasOwn(data, counterpart) ? counterpart : key;
  }

  /** @internal */
  protected beforeFormat(data: Data, payload: Payload): Data {
    return Lograge.beforeFormat(data, payload);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Base, null, "Lograge::LogSubscribers::Base"]]);
