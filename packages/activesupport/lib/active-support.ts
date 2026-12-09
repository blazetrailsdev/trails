import { deprecator } from "./deprecator.js";
import { ErrorReporter, currentErrorReporter, _setErrorReporter } from "./error-reporter.js";
import { ActiveSupport } from "./namespaces.js";
import { preserveTimezone, setPreserveTimezone } from "./core-ext/date-and-time/compatibility.js";
import * as Compatibility from "./core-ext/date-and-time/compatibility.js";
import * as Autoload from "./dependencies/autoload.js";
import type { Extended } from "@blazetrails/ruby-compat/include";
import { NumberHelper } from "./number-helper.js";
import "./cache/store.js";

export async function eagerLoadBang(): Promise<void> {
  await Autoload.eagerLoadBang.call(ActiveSupport);

  await (NumberHelper as typeof NumberHelper & Extended<typeof Autoload>).eagerLoadBang();
}

let _testOrder: string | null = null;

export function testOrder(): string | null {
  return _testOrder;
}

export function setTestOrder(value: string | null): void {
  _testOrder = value;
}

let _testParallelizationThreshold = 50;

export function testParallelizationThreshold(): number {
  return _testParallelizationThreshold;
}

export function setTestParallelizationThreshold(value: number): void {
  _testParallelizationThreshold = value;
}

export function cacheFormatVersion(): number {
  return ActiveSupport.Cache.formatVersion;
}

export function setCacheFormatVersion(value: number): void {
  ActiveSupport.Cache.formatVersion = value;
}

export function toTimePreservesTimezone(): boolean | string {
  return preserveTimezone();
}

export function setToTimePreservesTimezone(value: boolean | string | null | undefined): void {
  if (value == null || value === false) {
    deprecator().warn(
      "`to_time` will always preserve the receiver timezone rather than system local time in Rails 8.1. " +
        "To opt in to the new behavior, set `config.active_support.to_time_preserves_timezone = :zone`.",
    );
  } else if (value !== ":zone") {
    deprecator().warn(
      "`to_time` will always preserve the full timezone rather than offset of the receiver in Rails 8.1. " +
        "To opt in to the new behavior, set `config.active_support.to_time_preserves_timezone = :zone`.",
    );
  }

  setPreserveTimezone(value ?? null);
}

export function errorReporter(): ErrorReporter {
  return currentErrorReporter;
}

export function setErrorReporter(reporter: ErrorReporter): void {
  _setErrorReporter(reporter);
}

export function utcToLocalReturnsUtcOffsetTimes(): boolean {
  return Compatibility.utcToLocalReturnsUtcOffsetTimes();
}

export function setUtcToLocalReturnsUtcOffsetTimes(value: boolean): void {
  Compatibility.setUtcToLocalReturnsUtcOffsetTimes(value);
}

Object.defineProperties(ActiveSupport, {
  testOrder: { get: testOrder, set: setTestOrder, configurable: true, enumerable: true },
  testParallelizationThreshold: {
    get: testParallelizationThreshold,
    set: setTestParallelizationThreshold,
    configurable: true,
    enumerable: true,
  },
  errorReporter: {
    get: errorReporter,
    set: setErrorReporter,
    configurable: true,
    enumerable: true,
  },
});
Object.defineProperty(ActiveSupport, "eagerLoadBang", {
  value: eagerLoadBang,
  configurable: true,
  writable: true,
});
Object.assign(ActiveSupport, {
  utcToLocalReturnsUtcOffsetTimes,
  setUtcToLocalReturnsUtcOffsetTimes,
  cacheFormatVersion,
  setCacheFormatVersion,
  toTimePreservesTimezone,
  setToTimePreservesTimezone,
});

export { ActiveSupport };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Autoload, "Autoload", "ActiveSupport::Autoload"]]);
