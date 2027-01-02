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
  protected _processMainEvent(event: Event): void {
    if (Lograge.isIgnore(event)) return;

    const payload = event.payload;
    let data = this._extractRequest(event, payload);
    data = this._beforeFormat(data, payload);
    const formattedMessage = Lograge.formatter!.call(data);
    rbFSend(this.logger, Lograge.logLevel, formattedMessage);
  }

  /** @internal */
  protected _extractRequest(event: Event, payload: Payload): Data {
    const data = this._initialData(payload);
    Object.assign(data, this._extractStatus(payload));
    Object.assign(data, this._extractAllocations(event));
    Object.assign(data, this._extractRuntimes(event, payload));
    Object.assign(data, this._extractLocation());
    Object.assign(data, this._extractUnpermittedParams());
    return this._mergeOptions(data, this._customOptions(event));
  }

  /** @internal */
  protected _initialData(..._arg: unknown[]): Data {
    return {};
  }

  /** @internal */
  protected _extractRuntimes(..._arg: unknown[]): Data {
    return {};
  }

  /** @internal */
  protected _extractLocation(..._arg: unknown[]): Data {
    return {};
  }

  /** @internal */
  protected _extractUnpermittedParams(..._arg: unknown[]): Data {
    return {};
  }

  /** @internal */
  protected _extractStatus(payload: Payload): Data {
    const status = payload.status;
    const error = payload.exception;
    if (status != null && status !== false) {
      return { status: toI(status) };
    } else if (error != null && error !== false) {
      const [exception, message] = error as [string, unknown];
      return {
        status: this._getErrorStatusCode(exception),
        error: `${exception}: ${rbObjAsString(message)}`,
      };
    } else {
      return { status: this._defaultStatus() };
    }
  }

  /** @internal */
  protected _defaultStatus(): number {
    return 0;
  }

  /** @internal */
  protected _getErrorStatusCode(exceptionClassName: string): number {
    return ExceptionWrapper.statusCodeForException(exceptionClassName);
  }

  /** @internal */
  protected _extractAllocations(event: Event): Data {
    const allocations = rbObjRespondTo(event, "allocations") ? event.allocations : null;
    if (allocations != null) {
      return { allocations };
    } else {
      return {};
    }
  }

  /** @internal */
  protected _customOptions(event: Event): Data {
    const customOptions = Lograge.customOptions(event);
    const options = rtest(customOptions) ? customOptions : {};
    const { customPayload } = event.payload;
    return this._mergeOptions(
      rbObjDup(options),
      rtest(customPayload) ? (customPayload as Data) : {},
    );
  }

  /** @internal */
  protected _mergeOptions(data: Data, options: Data): Data {
    for (const [key, value] of Object.entries(options)) {
      hashAset(data, this._existingKey(data, key), value);
    }
    return data;
  }

  /** @internal */
  protected _existingKey(data: Data, key: string): string {
    if (Object.hasOwn(data, key)) return key;

    const counterpart = key.startsWith(":") ? key.slice(1) : `:${key}`;
    return Object.hasOwn(data, counterpart) ? counterpart : key;
  }

  /** @internal */
  protected _beforeFormat(data: Data, payload: Payload): Data {
    return Lograge.beforeFormat(data, payload);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Base, null, "Lograge::LogSubscribers::Base"]]);
