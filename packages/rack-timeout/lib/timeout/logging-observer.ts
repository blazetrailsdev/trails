import { Rack, type RackEnv } from "@blazetrails/rack";
import { type Logdev, Logger as TopLevelLogger } from "@blazetrails/ruby-compat/logger";
import { rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";
import { type RequestDetails, Timeout } from "./core.js";

type Level = "debug" | "info" | "error";

/** @noRailsEquivalent PERMANENT */
export type LevelLogger = Record<Level, (progname: null, block: () => string) => unknown>;

export class StateChangeLoggingObserver {
  static readonly STATE_LOG_LEVEL: Readonly<Record<string, Level>> = {
    expired: "error",
    ready: "info",
    active: "debug",
    timed_out: "error",
    completed: "info",
  };

  private _logger: LevelLogger | null;
  private _fallbackLogger: LevelLogger | null = null;

  constructor() {
    this._logger = null;
  }

  callback(): (env: RackEnv) => void {
    return this.logStateChange.bind(this);
  }

  static readonly SIMPLE_FORMATTER = (
    severity: string,
    _timestamp: unknown,
    _progname: unknown,
    msg: unknown,
  ): string => `${msg as string} at=${severity.toLowerCase()}\n`;

  static mkLogger(device: Logdev, level: number | string = TopLevelLogger.INFO): LevelLogger {
    const logger = new TopLevelLogger(device);
    logger.level = level;
    logger.formatter = this.SIMPLE_FORMATTER;
    return logger;
  }

  setLogger(logger: LevelLogger | null): void {
    this._logger = logger;
  }

  /** @internal */
  private logger(env: RackEnv | null = null): LevelLogger {
    const { Trails } = TopLevel as { Trails?: { logger?: LevelLogger | null } };
    const NullLogger = Rack.NullLogger as (abstract new (...args: never) => object) | undefined;
    const klass = this.constructor as typeof StateChangeLoggingObserver;
    return (
      this._logger ||
      (Trails != null && rbObjRespondTo(Trails, "logger") && Trails.logger) ||
      (env != null &&
        !(NullLogger != null && env["rack.logger"] instanceof NullLogger) &&
        (env["rack.logger"] as LevelLogger | null | undefined)) ||
      (env != null && env["rack.errors"] != null && klass.mkLogger(env["rack.errors"] as Logdev)) ||
      (this._fallbackLogger ??= klass.mkLogger(stderr))
    );
  }

  /** @internal */
  private logStateChange(env: RackEnv): void {
    const info = env[Timeout.ENV_INFO_KEY] as RequestDetails;
    const level = StateChangeLoggingObserver.STATE_LOG_LEVEL[info.state!];
    this.logger(env)[level](null, () => {
      let s = "source=rack-timeout";
      if (info.id != null) s += ` id=${info.id}`;
      if (info.wait != null) s += ` wait=${info.ms("wait")}`;
      if (info.timeout != null) s += ` timeout=${info.ms("timeout")}`;
      if (info.service != null) s += ` service=${info.ms("service")}`;
      if (info.term != null && info.term !== false) s += ` term_on_timeout=${info.term}`;
      if (info.state != null) s += ` state=${info.state}`;
      return s;
    });
  }
}

Timeout.StateChangeLoggingObserver = StateChangeLoggingObserver;
