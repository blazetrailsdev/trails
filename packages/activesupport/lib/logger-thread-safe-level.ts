import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { IsolatedExecutionState } from "./isolated-execution-state.js";
import { NameError } from "./core-ext/name-error.js";
import type { LogLevel } from "./logger.js";

function inspect(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  return String(value);
}

/** @internal */
export class LoggerThreadSafeLevel {
  /** @internal */
  declare protected localLevelKey: string;

  get localLevel(): number | null {
    return IsolatedExecutionState.get<number>(this.localLevelKey) ?? null;
  }

  set localLevel(level: number | LogLevel | null) {
    let value: number | null;
    if (typeof level === "number") {
      value = level;
    } else if (typeof level === "string" && level.startsWith(":")) {
      const constantName = level.slice(1).toUpperCase();
      const severity = (Logger.Severity as unknown as Record<string, number | undefined>)[
        constantName
      ];
      if (severity === undefined) {
        throw new NameError(
          `uninitialized constant Logger::Severity::${constantName}`,
          constantName,
        );
      }
      value = severity;
    } else if (level == null) {
      value = null;
    } else {
      throw new ArgumentError(`Invalid log level: ${inspect(level)}`);
    }

    if (value === null) {
      IsolatedExecutionState.delete(this.localLevelKey);
    } else {
      IsolatedExecutionState.set(this.localLevelKey, value);
    }
  }

  /** @inventedArm fork — PERMANENT */
  logAt<T>(level: number | LogLevel, fn: () => T): T {
    return IsolatedExecutionState.fork(this.localLevelKey, () => {
      const oldLocalLevel = this.localLevel;
      this.localLevel = level;
      return rbEnsure(
        () => fn(),
        () => {
          this.localLevel = oldLocalLevel;
        },
      );
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LoggerThreadSafeLevel, null, "ActiveSupport::LoggerThreadSafeLevel"]]);
