import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import type { Logger } from "@blazetrails/ruby-compat/logger";
import { KERNEL_METHODS } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Sanitizer } from "./core.js";
import { ValueSanitizer } from "./value-sanitizer.js";

export class SanitizedLogger {
  /** @internal */
  private _logger: Logger;
  /** @internal */
  private _valueSanitizer: ValueSanitizer;

  constructor(
    logger: object,
    {
      filteredKeys = Sanitizer.defaultFilteredKeys(),
      label = Sanitizer.filteredLabel(),
    }: { filteredKeys?: unknown; label?: unknown } = {},
  ) {
    this._logger = logger as Logger;
    this._valueSanitizer = new ValueSanitizer({ filteredKeys, label });
  }

  add(
    severity: number | null,
    message: unknown = null,
    progname: unknown = null,
    block?: () => unknown,
  ): unknown {
    if (block) {
      return this._logger.add(severity, this.sanitize(message), this.sanitize(progname), () =>
        this.sanitize(block()),
      );
    } else {
      return this._logger.add(severity, this.sanitize(message), this.sanitize(progname));
    }
  }

  append(message: string): unknown {
    return this._logger.append(this.sanitize(message) as string);
  }

  debug(progname: unknown = null, block?: () => unknown): unknown {
    return this.log("debug", progname, block);
  }

  info(progname: unknown = null, block?: () => unknown): unknown {
    return this.log("info", progname, block);
  }

  warn(progname: unknown = null, block?: () => unknown): unknown {
    return this.log("warn", progname, block);
  }

  error(progname: unknown = null, block?: () => unknown): unknown {
    return this.log("error", progname, block);
  }

  fatal(progname: unknown = null, block?: () => unknown): unknown {
    return this.log("fatal", progname, block);
  }

  unknown(progname: unknown = null, block?: () => unknown): unknown {
    return this.log("unknown", progname, block);
  }

  close(): unknown {
    return rbObjRespondTo(this._logger, "close") ? this._logger.close() : null;
  }

  get formatter(): Logger["formatter"] {
    return rbObjRespondTo(this._logger, "formatter") ? this._logger.formatter : null;
  }

  set formatter(formatter: Logger["formatter"]) {
    if (rbObjRespondTo(this._logger, "formatter=") || Object.hasOwn(this._logger, "formatter"))
      this._logger.formatter = formatter;
  }

  get level(): number | null {
    return rbObjRespondTo(this._logger, "level") ? this._logger.level : null;
  }

  set level(level: number | string) {
    if (rbObjRespondTo(this._logger, "level=") || Object.hasOwn(this._logger, "level"))
      this._logger.level = level;
  }

  get progname(): Logger["progname"] {
    return rbObjRespondTo(this._logger, "progname") ? this._logger.progname : null;
  }

  set progname(progname: Logger["progname"]) {
    if (rbObjRespondTo(this._logger, "progname=") || Object.hasOwn(this._logger, "progname"))
      this._logger.progname = progname;
  }

  respondToMissing(methodName: string, includePrivate = false): boolean {
    return (
      rbObjRespondTo(this._logger, methodName) ||
      rbCallSuper(this, SanitizedLogger.prototype.respondToMissing, methodName, includePrivate) ===
        true
    );
  }

  methodMissing(methodName: string, ...args: unknown[]): unknown {
    if (!rbObjRespondTo(this._logger, methodName)) {
      return rbCallSuper(this, SanitizedLogger.prototype.methodMissing, methodName, ...args);
    }

    return rbFSend(this._logger, methodName, ...args);
  }

  /** @internal */
  private log(
    level: "debug" | "info" | "warn" | "error" | "fatal" | "unknown",
    progname: unknown = null,
    block?: () => unknown,
  ): unknown {
    if (block) {
      return this._logger[level](this.sanitize(progname), () => this.sanitize(block()));
    } else {
      return this._logger[level](this.sanitize(progname));
    }
  }

  /** @internal */
  private sanitize(message: unknown): unknown {
    if (!(typeof message === "string" || message instanceof Uint8Array)) return message;

    return this._valueSanitizer.sanitize(message);
  }
}

Object.setPrototypeOf(
  SanitizedLogger.prototype,
  new Proxy(Object.create(Object.prototype) as object, {
    get(target, name, receiver: SanitizedLogger) {
      if (
        typeof name === "symbol" ||
        Reflect.has(target, name) ||
        KERNEL_METHODS.has(name) ||
        !Object.hasOwn(receiver, "_logger") ||
        !receiver.respondToMissing(name)
      ) {
        return Reflect.get(target, name, receiver);
      }
      const { _logger } = receiver as unknown as { _logger: Record<string, unknown> };
      if (typeof _logger[name] !== "function") return receiver.methodMissing(name);
      return (...args: unknown[]) => receiver.methodMissing(name, ...args);
    },
    set(target, name, value, receiver: SanitizedLogger) {
      if (
        typeof name === "symbol" ||
        !Object.hasOwn(receiver, "_logger") ||
        !receiver.respondToMissing(`${name}=`)
      ) {
        return Reflect.set(target, name, value, receiver);
      }
      receiver.methodMissing(`${name}=`, value);
      return true;
    },
  }),
);

Sanitizer.SanitizedLogger = SanitizedLogger;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SanitizedLogger, null, "OAuth2::AUTH_SANITIZER::SanitizedLogger"]]);
