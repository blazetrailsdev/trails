import { Thread } from "@blazetrails/ruby-compat/thread";
import { currentErrorReporter } from "./error-reporter.js";
import { Subscriber } from "./subscriber.js";
import type { Event } from "./notifications/instrumenter.js";
import type { BroadcastLogger } from "./broadcast-logger.js";
import type { Logger } from "./logger.js";
import type { Notifications } from "./notifications.js";
import { TopLevel } from "./namespaces.js";
import { transformKeys } from "./hash-utils.js";
import { rbObjRespondTo, rbModName } from "@blazetrails/ruby-compat/object";
import { publicInstanceMethods } from "@blazetrails/ruby-compat/include";

export class LogSubscriber extends Subscriber {
  static readonly MODES: Record<string, number> = {
    clear: 0,
    bold: 1,
    italic: 3,
    underline: 4,
  };

  static readonly BLACK = "\x1b[30m";
  static readonly RED = "\x1b[31m";
  static readonly GREEN = "\x1b[32m";
  static readonly YELLOW = "\x1b[33m";
  static readonly BLUE = "\x1b[34m";
  static readonly MAGENTA = "\x1b[35m";
  static readonly CYAN = "\x1b[36m";
  static readonly WHITE = "\x1b[37m";

  static colorizeLogging = true;

  static get logLevels(): Map<string, (logger: Logger | BroadcastLogger) => boolean> {
    if (!Object.hasOwn(this, "_logLevels")) {
      const parent = Object.getPrototypeOf(this) as typeof LogSubscriber | undefined;
      this._logLevels =
        parent && typeof parent === "function" && "logLevels" in parent
          ? new Map(parent.logLevels)
          : new Map();
    }
    return this._logLevels!;
  }

  static set logLevels(value: Map<string, (logger: Logger | BroadcastLogger) => boolean>) {
    this._logLevels = value;
  }

  declare private static _logLevels?: Map<string, (logger: Logger | BroadcastLogger) => boolean>;

  static readonly LEVEL_CHECKS: Record<string, (logger: Logger | BroadcastLogger) => boolean> = {
    debug: (logger) => !logger.isDebug(),
    info: (logger) => !logger.isInfo(),
    error: (logger) => !logger.isError(),
  };

  private static _logger: Logger | BroadcastLogger | null = null;

  static get logger(): Logger | BroadcastLogger | null {
    return (this._logger ??=
      TopLevel.Trails !== undefined && rbObjRespondTo(TopLevel.Trails, "logger")
        ? TopLevel.Trails.logger
        : null);
  }

  static set logger(value: Logger | BroadcastLogger | null) {
    this._logger = value;
  }

  static logSubscribers(): Subscriber[] {
    return this.subscribers;
  }

  static flushAllBang(): void {
    const l = this.logger;
    if (l && "flush" in l && typeof l.flush === "function") {
      l.flush();
    }
  }

  static attachTo(
    namespace: string,
    subscriber?: Subscriber,
    notifier?: typeof Notifications,
    options?: { inheritAll?: boolean },
  ): string[] {
    const result = super.attachTo(namespace, subscriber, notifier, options);
    this._setEventLevels();
    return result;
  }

  /**
   * @internal
   * @missingRailsCall merge — PERMANENT
   */
  static subscribeLogLevel(method: string, level: string): void {
    const check = this.LEVEL_CHECKS[level];
    if (!check) throw new Error(`Unknown level check: ${level}`);
    this.logLevels.set(method, check);
    this._setEventLevels();
  }

  /** @missingRailsArgs public_instance_methods — PERMANENT */
  protected static override fetchPublicMethods(
    subscriber: Subscriber,
    inheritAll: boolean,
  ): string[] {
    const baseKeys = new Set(publicInstanceMethods(LogSubscriber, true));
    const keys = new Set<string>();
    let proto = Object.getPrototypeOf(subscriber);

    while (
      proto &&
      proto !== LogSubscriber.prototype &&
      proto !== Subscriber.prototype &&
      proto !== Object.prototype
    ) {
      for (const key of Object.getOwnPropertyNames(proto)) {
        if (
          key !== "constructor" &&
          !key.startsWith("_") &&
          !baseKeys.has(key) &&
          typeof Reflect.get(subscriber, key) === "function"
        ) {
          keys.add(key);
        }
      }
      if (!inheritAll) break;
      proto = Object.getPrototypeOf(proto);
    }

    return Array.from(keys).map((k) => {
      const event = k.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
      return event.startsWith("is_") ? `${event.slice(3)}?` : event;
    });
  }

  private static _setEventLevels(): void {
    const sub = this.subscriber as LogSubscriber | undefined;
    if (!sub) return;
    sub.eventLevels = transformKeys(this.logLevels, (k) => `${k}.${this.namespace}`);
  }

  eventLevels: Map<string, (logger: Logger | BroadcastLogger) => boolean>;

  constructor() {
    super();
    this.eventLevels = new Map();
  }

  get logger(): Logger | BroadcastLogger | null {
    return LogSubscriber.logger;
  }

  get colorizeLogging(): boolean {
    return (this.constructor as typeof LogSubscriber).colorizeLogging;
  }

  set colorizeLogging(value: boolean) {
    (this.constructor as typeof LogSubscriber).colorizeLogging = value;
  }

  /** @missingRailsCall call — PERMANENT */
  isSilenced(event: Event | string): boolean {
    const l = this.logger;
    if (!l) return true;
    const name = typeof event === "string" ? event : event.name;
    const check = this.eventLevels.get(name);
    return check ? check(l) : false;
  }

  override call(event: Event): unknown {
    try {
      if (this.logger) return super.call(event);
      return null;
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      return this._logException(event.name, e);
    }
  }

  protected info(progname: string | null = null, block?: () => string): boolean | null {
    return this.logger ? this.logger.info(progname, block) : null;
  }

  protected debug(progname: string | null = null, block?: () => string): boolean | null {
    return this.logger ? this.logger.debug(progname, block) : null;
  }

  protected warn(progname: string | null = null, block?: () => string): boolean | null {
    return this.logger ? this.logger.warn(progname, block) : null;
  }

  protected error(progname: string | null = null, block?: () => string): boolean | null {
    return this.logger ? this.logger.error(progname, block) : null;
  }

  protected fatal(progname: string | null = null, block?: () => string): boolean | null {
    return this.logger ? this.logger.fatal(progname, block) : null;
  }

  protected unknown(progname: string | null = null, block?: () => string): boolean | null {
    return this.logger ? this.logger.unknown(progname, block) : null;
  }

  protected color(
    text: string,
    color: string | symbol,
    modeOptions: Record<string, boolean> = {},
  ): string {
    if (!this.colorizeLogging) return text;
    let c: string;
    if (typeof color === "string" && color.startsWith("\x1b")) {
      c = color;
    } else {
      const name = String(color).toUpperCase();
      c = (Reflect.get(this.constructor, name) as string | undefined) ?? "";
    }
    const mode = this._modeFrom(modeOptions);
    const clear = `\x1b[${LogSubscriber.MODES.clear}m`;
    return `${mode}${c}${text}${clear}`;
  }

  private _modeFrom(options: Record<string, boolean>): string {
    const modes: number[] = [];
    for (const [key, val] of Object.entries(options)) {
      if (val && LogSubscriber.MODES[key] !== undefined) {
        modes.push(LogSubscriber.MODES[key]);
      }
    }
    if (modes.length === 0) return "";
    return `\x1b[${modes.join(";")}m`;
  }

  private _logException(name: string, e: Error): boolean | null {
    const reported = currentErrorReporter.report(e, { source: name });
    if (reported instanceof Promise) new Thread(() => reported);

    const l = this.logger;
    if (l) {
      return l.error(
        `Could not log ${JSON.stringify(name)} event. ${rbModName(e.constructor)}: ${e.message} ${e.stack}`,
      );
    }
    return null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LogSubscriber, null, "ActiveSupport::LogSubscriber"]]);
