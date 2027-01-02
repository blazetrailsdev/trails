import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { excBacktraceLocations } from "@blazetrails/ruby-compat/backtrace-location";
import {
  rbInspect,
  rbModName,
  rbObjClass,
  rbObjRespondTo,
  rbProcCall,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ExecutionContext } from "./execution-context.js";
import { IsolatedExecutionState } from "./isolated-execution-state.js";
export type ErrorSeverity = "error" | "warning" | "info";

export interface ErrorContext {
  [key: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface ErrorSubscriber {
  report(
    error: Error,
    opts: {
      handled: boolean;
      severity: ErrorSeverity;
      context: ErrorContext;
      source: string;
    },
  ): void | Promise<void>;
}

type ErrorReporterLogger = { fatal(message?: string | (() => string)): unknown };

type ErrorClass = abstract new (...args: any[]) => Error;

type ErrorSubscriberClass = abstract new (...args: any[]) => ErrorSubscriber;

const ABOVE_STANDARD_ERROR = Symbol.for("@blazetrails/activesupport:aboveStandardError");

export class ErrorReporter {
  static readonly SEVERITIES: ErrorSeverity[] = ["error", "warning", "info"];
  static readonly DEFAULT_SOURCE = "application";
  static readonly DEFAULT_RESCUE: readonly ErrorClass[] = Object.freeze([Error]);

  static readonly UnexpectedError = class UnexpectedError extends Error {
    /** @noRailsEquivalent PERMANENT */
    readonly [ABOVE_STANDARD_ERROR] = true;

    constructor(message: string, options?: { cause?: unknown }) {
      super(message, options);
      this.name = "UnexpectedError";
    }
  };

  logger: ErrorReporterLogger | null;
  debugMode: boolean;

  private subscribers: ErrorSubscriber[];
  private contextMiddlewares: ErrorContextMiddlewareStack;

  constructor(...subscribers: (ErrorSubscriber | ErrorSubscriber[])[]);
  constructor(
    ...args: [
      ...subscribers: (ErrorSubscriber | ErrorSubscriber[])[],
      options: { logger?: ErrorReporterLogger | null },
    ]
  );
  constructor(...args: unknown[]) {
    const [subscribers, { logger = null }] = splitKwargs<{
      logger?: ErrorReporterLogger | null;
    }>(args, respondsToReport);
    this.subscribers = (subscribers as (ErrorSubscriber | ErrorSubscriber[])[]).flat();
    this.logger = logger;
    this.debugMode = false;
    this.contextMiddlewares = new ErrorContextMiddlewareStack();
  }

  /** @inventedArm if — PERMANENT */
  handle<T>(...args: [fn: () => T]): T | null | Promise<Awaited<T> | null>;
  handle<T>(...args: [opts: HandleOptions, fn: () => T]): T | null | Promise<Awaited<T> | null>;
  handle<T>(
    ...args: [...errorClasses: ErrorClass[], fn: () => T]
  ): T | null | Promise<Awaited<T> | null>;
  handle<T>(
    ...args: [...errorClasses: ErrorClass[], opts: HandleOptions, fn: () => T]
  ): T | null | Promise<Awaited<T> | null>;
  handle<T>(...args: unknown[]): T | null | Promise<Awaited<T> | null> {
    const [errorClasses, opts, fn] = splitBlockArgs<HandleOptions, T>(args);
    const {
      severity = "warning",
      context = {},
      fallback = null,
      source = ErrorReporter.DEFAULT_SOURCE,
    } = opts;

    const rescue = (error: unknown): T | null | Promise<Awaited<T> | null> => {
      if (!rescues(errorClasses, error)) throw error;
      const reported = this.report(error, { handled: true, severity, context, source });
      const value = () => (fallback != null && fallback !== false ? (fallback as () => T)() : null);
      return reported instanceof Promise
        ? (reported.then(value) as Promise<Awaited<T> | null>)
        : value();
    };
    try {
      const result = fn();
      return result instanceof Promise ? (result.catch(rescue) as T) : result;
    } catch (error) {
      return rescue(error);
    }
  }

  /** @inventedArm if — PERMANENT */
  record<T>(...args: [fn: () => T]): T | Promise<Awaited<T>>;
  record<T>(...args: [opts: RecordOptions, fn: () => T]): T | Promise<Awaited<T>>;
  record<T>(...args: [...errorClasses: ErrorClass[], fn: () => T]): T | Promise<Awaited<T>>;
  record<T>(
    ...args: [...errorClasses: ErrorClass[], opts: RecordOptions, fn: () => T]
  ): T | Promise<Awaited<T>>;
  record<T>(...args: unknown[]): T | Promise<Awaited<T>> {
    const [errorClasses, opts, fn] = splitBlockArgs<RecordOptions, T>(args);
    const { severity = "error", context = {}, source = ErrorReporter.DEFAULT_SOURCE } = opts;

    const rescue = (error: unknown): Promise<never> => {
      if (!rescues(errorClasses, error)) throw error;
      const reported = this.report(error, { handled: false, severity, context, source });
      if (reported instanceof Promise) {
        return reported.then(() => {
          throw error;
        });
      }
      throw error;
    };
    try {
      const result = fn();
      return result instanceof Promise ? (result.catch(rescue) as T) : result;
    } catch (error) {
      return rescue(error);
    }
  }

  unexpected(
    error: Error | string,
    {
      severity = "warning",
      context = {},
      source = ErrorReporter.DEFAULT_SOURCE,
    }: { severity?: ErrorSeverity; context?: ErrorContext; source?: string } = {},
  ): null | Promise<null> {
    if (typeof error === "string") error = new RuntimeError(error);

    if (this.debugMode) {
      this.ensureBacktrace(error);
      const unexpected = new ErrorReporter.UnexpectedError(
        `${rbModName(rbObjClass(error))}: ${error.message}`,
        { cause: error },
      );
      unexpected.stack = error.stack;
      throw unexpected;
    } else {
      return this.report(error, { handled: true, severity, context, source });
    }
  }

  subscribe(subscriber: ErrorSubscriber): void {
    if (typeof (subscriber as { report?: unknown })?.report !== "function") {
      throw new ArgumentError("Error subscribers must respond to #report");
    }
    this.subscribers.push(subscriber);
  }

  unsubscribe(subscriber: ErrorSubscriber | ErrorSubscriberClass): void {
    deleteIf(this.subscribers, (s) => caseEquals(subscriber, s));
  }

  disable<T>(subscriber: ErrorSubscriber | ErrorSubscriberClass, fn: () => T): T {
    const disabledSubscribers =
      IsolatedExecutionState.get<Array<ErrorSubscriber | ErrorSubscriberClass>>(this) ??
      IsolatedExecutionState.set(this, []);
    disabledSubscribers.push(subscriber);
    try {
      return fn();
    } finally {
      deleteFrom(disabledSubscribers, subscriber);
    }
  }

  setContext(attrs: Record<string, unknown>): void {
    ExecutionContext.set(attrs);
  }

  addMiddleware(middleware: ErrorContextMiddleware): ErrorContextMiddleware[] {
    return this.contextMiddlewares.use(middleware);
  }

  /** @inventedArm if — PERMANENT */
  report(
    error: Error,
    {
      handled = true,
      severity = handled ? ("warning" as const) : ("error" as const),
      context = {},
      source = ErrorReporter.DEFAULT_SOURCE,
    }: {
      handled?: boolean;
      severity?: ErrorSeverity;
      context?: ErrorContext | null;
      source?: string;
    } = {},
  ): null | Promise<null> {
    if (
      (error as unknown as Record<symbol, unknown>)?.[TRAILS_ERROR_REPORTED] !== undefined ||
      pendingErrors.has(error)
    )
      return null;
    if (!(error instanceof Error)) {
      throw new ArgumentError(`Reported error must be an Exception, got: ${rbInspect(error)}`);
    }

    this.ensureBacktrace(error);

    if (!ErrorReporter.SEVERITIES.includes(severity)) {
      throw new ArgumentError(
        `severity must be one of ${ErrorReporter.SEVERITIES.map((s) => `:${s}`).join(", ")}, got: :${severity}`,
      );
    }

    const fullContext = this.contextMiddlewares.execute(error, {
      context: { ...ExecutionContext.toH(), ...(context ?? {}) },
      handled,
      severity,
      source,
    });

    const disabledSubscribers =
      IsolatedExecutionState.get<Array<ErrorSubscriber | ErrorSubscriberClass>>(this)?.slice();
    const rescue = (subscriberError: unknown): void => {
      if (this.logger) {
        this.logger.fatal(
          `Error subscriber raised an error: ${(subscriberError as Error).message} (${(subscriberError as Error).name})\n` +
            ((subscriberError as Error).stack ?? ""),
        );
      } else {
        throw subscriberError;
      }
    };
    const eachSubscriber = (subscribers: ErrorSubscriber[]): void | Promise<void> => {
      for (const [i, subscriber] of subscribers.entries()) {
        try {
          if (!disabledSubscribers?.some((s) => caseEquals(s, subscriber))) {
            const reported = subscriber.report(error, {
              handled,
              severity,
              context: fullContext,
              source,
            });
            if (typeof reported?.then === "function") {
              const rest = subscribers.slice(i + 1);
              return Promise.resolve(reported)
                .catch(rescue)
                .then(() => eachSubscriber(rest));
            }
          }
        } catch (subscriberError) {
          rescue(subscriberError);
        }
      }
    };
    const eachCause = (block: (error: object) => void): null => {
      let marked: unknown = error;
      while (marked != null) {
        if (!Object.isFrozen(marked)) block(marked);
        marked = (marked as { cause?: unknown }).cause;
      }
      return null;
    };
    const mark = (): null =>
      eachCause((marked) => {
        (marked as Record<symbol, unknown>)[TRAILS_ERROR_REPORTED] = true;
      });

    const reported = eachSubscriber(this.subscribers);
    if (reported instanceof Promise) {
      const pending: object[] = [];
      eachCause((marked) => pending.push(marked));
      for (const marked of pending) pendingErrors.add(marked);
      return reported.then(mark).finally(() => {
        for (const marked of pending) pendingErrors.delete(marked);
      });
    }
    return mark();
  }

  private ensureBacktrace(error: Error): void {
    if (Object.isFrozen(error)) return;
    if (error?.stack != null) return;

    if (Error.captureStackTrace == null) return;
    Error.captureStackTrace(error);

    const backtraceLocations = excBacktraceLocations(error)!;
    const __FILE__ = backtraceLocations[0]?.path;
    let count = 0;
    while (backtraceLocations.length > 0 && backtraceLocations[0].path === __FILE__) {
      count += 1;
      backtraceLocations.shift();
    }

    const backtrace = error.stack!.split("\n");
    const firstFrame = backtrace.findIndex((line) => /^\s+at /.test(line));
    backtrace.splice(firstFrame === -1 ? 0 : firstFrame, count);
    error.stack = backtrace.join("\n");
  }
}

interface ErrorContextMiddlewareOptions {
  handled: boolean;
  severity: ErrorSeverity;
  context: ErrorContext;
  source: string;
}

type ContextMiddleware = {
  call(error: Error, options: ErrorContextMiddlewareOptions): ErrorContext;
};

type ErrorContextMiddleware = (ContextMiddleware["call"] & ContextMiddleware) | ContextMiddleware;

/** @internal */
export class ErrorContextMiddlewareStack {
  private stack: ErrorContextMiddleware[];

  constructor() {
    this.stack = [];
  }

  use(middleware: ErrorContextMiddleware): ErrorContextMiddleware[] {
    if (!rbObjRespondTo(middleware, "call")) {
      throw new ArgumentError("Error context middleware must respond to #call");
    }

    this.stack.push(middleware);
    return this.stack;
  }

  execute(
    error: Error,
    { handled, severity, context, source }: ErrorContextMiddlewareOptions,
  ): ErrorContext {
    return this.stack.reduce(
      (c, middleware) =>
        rbProcCall(middleware, error, { context: c, handled, severity, source }) as ErrorContext,
      context,
    );
  }
}

export interface HandleOptions {
  severity?: ErrorSeverity;
  context?: ErrorContext;
  fallback?: (() => unknown) | unknown;
  source?: string;
}

export interface RecordOptions {
  severity?: ErrorSeverity;
  context?: ErrorContext;
  source?: string;
}

const TRAILS_ERROR_REPORTED = Symbol.for("__trails_error_reported");

const pendingErrors = new WeakSet<object>();

function caseEquals(subscriber: unknown, s: unknown): boolean {
  if (typeof subscriber === "function") return s instanceof (subscriber as ErrorSubscriberClass);
  return subscriber === s;
}

function deleteFrom<T>(array: T[], value: T): void {
  deleteIf(array, (element) => element === value);
}

function deleteIf<T>(array: T[], predicate: (element: T) => boolean): void {
  for (let i = array.length - 1; i >= 0; i--) {
    if (predicate(array[i])) array.splice(i, 1);
  }
}

function rescues(errorClasses: readonly ErrorClass[], error: unknown): error is Error {
  return errorClasses.some(
    (cls) =>
      error instanceof cls &&
      !(
        cls === Error &&
        (error as unknown as Record<symbol, unknown>)[ABOVE_STANDARD_ERROR] === true
      ),
  );
}

function splitKwargs<O>(
  args: readonly unknown[],
  isPositional: (value: unknown) => boolean = () => false,
): [readonly unknown[], O] {
  const last = args[args.length - 1];
  if (isKwargs(last) && !isPositional(last)) return [args.slice(0, -1), last as O];
  return [args, {} as O];
}

function splitBlockArgs<O, T>(args: readonly unknown[]): [readonly ErrorClass[], O, () => T] {
  const rest = args.slice();
  const fn = rest.pop() as () => T;
  const [errorClassArgs, opts] = splitKwargs<O>(rest);

  let errorClasses = errorClassArgs as readonly ErrorClass[];
  if (errorClasses.length === 0) errorClasses = ErrorReporter.DEFAULT_RESCUE;
  return [errorClasses, opts, fn];
}

function respondsToReport(value: unknown): boolean {
  return typeof (value as { report?: unknown })?.report === "function";
}

function isKwargs(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

/** @internal */
export let currentErrorReporter = new ErrorReporter();

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _setErrorReporter(reporter: ErrorReporter): void {
  currentErrorReporter = reporter;
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ErrorReporter, null, "ActiveSupport::ErrorReporter"],
  [
    () => ErrorContextMiddlewareStack,
    null,
    "ActiveSupport::ErrorReporter::ErrorContextMiddlewareStack",
  ],
  [() => ErrorReporter, "UnexpectedError", "ActiveSupport::ErrorReporter::UnexpectedError"],
]);
