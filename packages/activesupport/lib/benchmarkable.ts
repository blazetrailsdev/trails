import { Benchmark } from "./benchmark.js";
import { assertValidKeys } from "./hash-utils.js";

export interface BenchmarkLogger {
  debug(message?: string | (() => string) | null, block?: () => string): void;
  info(message?: string | (() => string) | null, block?: () => string): void;
  warn(message?: string | (() => string) | null, block?: () => string): void;
  error(message?: string | (() => string) | null, block?: () => string): void;
  fatal(message?: string | (() => string) | null, block?: () => string): void;
  silence?(tempLevel?: number, fn?: () => void): void;
}

export interface BenchmarkOptions {
  level?: "debug" | "info" | "warn" | "error";
  silence?: boolean;
}

export interface Benchmarkable {
  logger?: BenchmarkLogger | null;
}

const monotonicNow = (): number => globalThis.performance?.now() ?? Date.now();

export function benchmark<T>(
  this: Benchmarkable,
  block: () => T | Promise<T>,
): T | Promise<Awaited<T>>;
export function benchmark<T>(
  this: Benchmarkable,
  message: string,
  options: BenchmarkOptions,
  block: () => T | Promise<T>,
): T | Promise<Awaited<T>>;
export function benchmark<T>(
  this: Benchmarkable,
  message: string,
  block: () => T | Promise<T>,
): T | Promise<Awaited<T>>;
export function benchmark<T>(
  this: Benchmarkable,
  messageOrBlock: string | (() => T | Promise<T>) = "Benchmarking",
  optionsOrBlock?: BenchmarkOptions | (() => T | Promise<T>),
  maybeBlock?: () => T | Promise<T>,
): T | Promise<Awaited<T>> {
  const message = typeof messageOrBlock === "function" ? "Benchmarking" : messageOrBlock;
  const block =
    typeof messageOrBlock === "function"
      ? messageOrBlock
      : typeof optionsOrBlock === "function"
        ? optionsOrBlock
        : maybeBlock!;
  const options: BenchmarkOptions =
    typeof optionsOrBlock === "function" || typeof optionsOrBlock === "undefined"
      ? {}
      : optionsOrBlock;

  const logger = this?.logger;
  if (logger) {
    assertValidKeys(options as Record<string, unknown>, ["level", "silence"]);
    options.level ||= "info";

    let result: T | Promise<T>;
    let start = 0;
    let ms = Benchmark.realtime(":float_millisecond", () => {
      start = monotonicNow();
      if (options.silence && typeof logger.silence === "function") {
        logger.silence(undefined, () => {
          result = block();
        });
      } else {
        result = block();
      }
    });
    const finish = (): T | Promise<Awaited<T>> => {
      logger[options.level!](`${message} (${ms.toFixed(1)}ms)`);
      return result as Awaited<T>;
    };

    if (result! instanceof Promise) {
      return (result as Promise<Awaited<T>>).then((val) => {
        result = val;
        ms = monotonicNow() - start;
        return finish() as Awaited<T>;
      });
    }
    return finish();
  } else {
    return block() as T | Promise<Awaited<T>>;
  }
}

export const Benchmarkable = { benchmark };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Benchmarkable, null, "ActiveSupport::Benchmarkable"]]);
