import { Time } from "@blazetrails/date";
import {
  Rack,
  type RackApp,
  type RackEnv,
  type RackMiddleware,
  type RackResponse,
} from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { excBacktrace, excSetBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { getChildProcess } from "@blazetrails/ruby-compat/child-process-adapter";
import { Exception, excSetupMessage } from "@blazetrails/ruby-compat/exception";
import { fetch } from "@blazetrails/ruby-compat/hash";
import {
  defineModule,
  include,
  type Included,
  rbMakeException,
} from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { rbStrToF } from "@blazetrails/ruby-compat/string/convert";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { Thread, vmLeave } from "@blazetrails/ruby-compat/thread";
import type { Logger } from "./logger.js";
import type { StateChangeLoggingObserver } from "./logging-observer.js";
import { MonotonicTime } from "./support/monotonic-time.js";
import { type RepeatEvent, Scheduler } from "./support/scheduler.js";
import "./support/timeout.js";

type TimeoutProperty = number | false;
type State = "expired" | "ready" | "active" | "timed_out" | "completed";

export const ExceptionWithEnv = defineModule({});

export interface ExceptionWithEnv {
  readonly env: RackEnv;
}

export class Error extends RuntimeError implements ExceptionWithEnv {
  readonly env: RackEnv;

  constructor(env: RackEnv) {
    super();
    this.env = env;
  }
}
include(Error, ExceptionWithEnv);

export class RequestExpiryError extends Error {}

export class RequestTimeoutError extends Error {}

export class RequestTimeoutException extends Exception implements ExceptionWithEnv {
  readonly env: RackEnv;

  constructor(env: RackEnv) {
    super();
    this.env = env;
  }
}
include(RequestTimeoutException, ExceptionWithEnv);

export class RequestDetails extends Struct.new(
  "id",
  "wait",
  "service",
  "timeout",
  "state",
  "term",
) {
  declare id: string | null;
  declare wait: number | null;
  declare service: number | null;
  declare timeout: number | null;
  declare state: State | null;
  declare term: TimeoutProperty | null;

  ms(k: "wait" | "service" | "timeout"): string | null {
    if (this[k] != null) return format("%.fms", this[k] * 1000);
    return null;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include Rack::Timeout::MonotonicTime` */
export interface Timeout extends Included<typeof MonotonicTime> {}

export class Timeout {
  static readonly ExceptionWithEnv = ExceptionWithEnv;
  static readonly Error = Error;
  static readonly RequestExpiryError = RequestExpiryError;
  static readonly RequestTimeoutError = RequestTimeoutError;
  static readonly RequestTimeoutException = RequestTimeoutException;
  static readonly RequestDetails = RequestDetails;
  static readonly MonotonicTime = MonotonicTime;
  static readonly Scheduler = Scheduler;
  declare static Logger: typeof Logger;
  declare static StateChangeLoggingObserver: typeof StateChangeLoggingObserver;

  static readonly VALID_STATES: readonly State[] = [
    "expired",
    "ready",
    "active",
    "timed_out",
    "completed",
  ];
  static readonly ENV_INFO_KEY = "rack-timeout.info";
  static readonly HTTP_X_REQUEST_ID = "HTTP_X_REQUEST_ID";
  static readonly ACTION_DISPATCH_REQUEST_ID = "action_dispatch.request_id";

  static {
    include(this, MonotonicTime);
  }

  readTimeoutProperty(value: unknown, default_: unknown): TimeoutProperty {
    if (value == null) return this.readTimeoutProperty(default_, default_);
    if (value === false) return false;
    if (value === 0) return false;
    if (!(typeof value === "number" && value > 0)) {
      throw new ArgumentError(
        `value ${rbInspect(value)} should be false, zero, or a positive number.`,
      );
    }
    return value;
  }

  readonly serviceTimeout: TimeoutProperty;
  readonly waitTimeout: TimeoutProperty;
  readonly waitOvertime: TimeoutProperty;
  readonly servicePastWait: unknown;
  readonly termOnTimeout: TimeoutProperty;
  private _app: RackApp | RackMiddleware;

  constructor(
    app: RackApp | RackMiddleware,
    {
      serviceTimeout = null,
      waitTimeout = null,
      waitOvertime = null,
      servicePastWait = "not_specified",
      termOnTimeout = null,
    }: {
      serviceTimeout?: TimeoutProperty | null;
      waitTimeout?: TimeoutProperty | null;
      waitOvertime?: TimeoutProperty | null;
      servicePastWait?: unknown;
      termOnTimeout?: TimeoutProperty | null;
    } = {},
  ) {
    this.termOnTimeout = this.readTimeoutProperty(
      termOnTimeout,
      toI(fetch<string | number>(ENV, "RACK_TIMEOUT_TERM_ON_TIMEOUT", 0)),
    );
    this.serviceTimeout = this.readTimeoutProperty(
      serviceTimeout,
      toI(fetch<string | number>(ENV, "RACK_TIMEOUT_SERVICE_TIMEOUT", 15)),
    );
    this.waitTimeout = this.readTimeoutProperty(
      waitTimeout,
      toI(fetch<string | number>(ENV, "RACK_TIMEOUT_WAIT_TIMEOUT", 30)),
    );
    this.waitOvertime = this.readTimeoutProperty(
      waitOvertime,
      toI(fetch<string | number>(ENV, "RACK_TIMEOUT_WAIT_OVERTIME", 60)),
    );
    this.servicePastWait =
      servicePastWait === "not_specified"
        ? String(fetch(ENV, "RACK_TIMEOUT_SERVICE_PAST_WAIT", false)) !== "false"
        : servicePastWait;

    if (this.termOnTimeout !== false && !rbObjRespondTo(getChildProcess(), "fork")) {
      throw new NotImplementedError(
        `The platform running your application does not support forking (i.e. Windows, JVM, etc).

To avoid this error, either specify RACK_TIMEOUT_TERM_ON_TIMEOUT=0 or
leave it as default (which will have the same result).

`,
      );
    }
    this._app = app;
  }

  static readonly RT = this;

  async call(env: RackEnv): Promise<RackResponse> {
    const { RT } = Timeout;
    const info = (env[RT.ENV_INFO_KEY] ??= new RequestDetails()) as RequestDetails;
    info.id ??= (env[RT.HTTP_X_REQUEST_ID] ??
      env[RT.ACTION_DISPATCH_REQUEST_ID] ??
      SecureRandom.uuid()) as string;

    const timeStartedService = Time.now();
    const tsStartedService = this.fsecs();
    const timeStartedWait = RT._readXRequestStart(env);
    const effectiveOvertime =
      this.waitOvertime !== false && RT._isRequestHasBody(env) ? this.waitOvertime : 0;
    let secondsServiceLeft: number | null = null;

    if (timeStartedWait != null && this.waitTimeout !== false) {
      let secondsWaited = timeStartedService.minus(timeStartedWait) as number;
      if (secondsWaited < 0) secondsWaited = 0;
      const finalWaitTimeout = this.waitTimeout + effectiveOvertime;
      secondsServiceLeft = finalWaitTimeout - secondsWaited;
      info.wait = secondsWaited;
      info.timeout = finalWaitTimeout;

      if (secondsServiceLeft <= 0) {
        RT._setStateBang(env, "expired");
        throw rbMakeException(
          new RequestExpiryError(env),
          `Request older than ${info.ms("timeout")}.`,
        );
      }
    }

    if (this.serviceTimeout === false) return rbProcCall(this._app, env) as Promise<RackResponse>;

    info.timeout = this.serviceTimeout;
    if (
      !(this.servicePastWait != null && this.servicePastWait !== false) &&
      secondsServiceLeft != null &&
      secondsServiceLeft > 0 &&
      secondsServiceLeft < this.serviceTimeout
    ) {
      info.timeout = secondsServiceLeft;
    }
    info.term = this.termOnTimeout;
    RT._setStateBang(env, "ready");

    let heartbeatEvent: RepeatEvent | null = null;
    const registerStateChange = (status: State = "active") => {
      if (status !== "active") heartbeatEvent!.cancelBang();
      info.service = this.fsecs() - tsStartedService;
      RT._setStateBang(env, status);
    };
    heartbeatEvent = await RT.Scheduler.runEvery(1, () => registerStateChange("active"));

    const timeout = new RT.Scheduler.Timeout((appThread) => {
      registerStateChange("timed_out");

      let message = "Request ";
      if (info.wait != null) message += `waited ${info.ms("wait")}, then `;
      message += `ran for longer than ${info.ms("timeout")} `;
      if (this.termOnTimeout !== false) {
        const main = Thread.main;
        if (main.get("RACK_TIMEOUT_COUNT") == null) main.set("RACK_TIMEOUT_COUNT", 0);
        main.set("RACK_TIMEOUT_COUNT", (main.get("RACK_TIMEOUT_COUNT") as number) + 1);

        if ((main.get("RACK_TIMEOUT_COUNT") as number) >= this.termOnTimeout) {
          message += `, sending SIGTERM to process ${Process.pid}`;
          Process.kill("SIGTERM", Process.pid);
        } else {
          message += `, ${main.get("RACK_TIMEOUT_COUNT")}/${this.termOnTimeout} timeouts allowed before SIGTERM for process ${Process.pid}`;
        }
      }

      appThread.raise(new RequestTimeoutException(env), message);
    });

    const response = await timeout.timeout(info.timeout, async () => {
      try {
        return await vmLeave(() => rbProcCall(this._app, env) as Promise<RackResponse>);
      } catch (e) {
        if (e instanceof RequestTimeoutException) {
          const error = rbMakeException(new RequestTimeoutError(env), e.message);
          excSetBacktrace(error, excBacktrace(e));
          throw excSetupMessage(error, e);
        }
        throw e;
      } finally {
        registerStateChange("completed");
      }
    });

    return response;
  }

  static readonly RX_NGINX_X_REQUEST_START = /^(?:t=)?(\d+)\.(\d{3})$/m;
  static readonly RX_HEROKU_X_REQUEST_START = /^(\d+)$/m;
  static readonly RX_APACHE_X_REQUEST_START = /^t=(\d{16})$/m;
  static readonly HTTP_X_REQUEST_START = "HTTP_X_REQUEST_START";

  /** @missingRailsArgs join — PERMANENT */
  static _readXRequestStart(env: RackEnv): Time | null {
    const s = env[this.HTTP_X_REQUEST_START] as string | null | undefined;
    if (s == null) return null;
    let m: RegExpMatchArray | null;
    if (
      (m = s.match(this.RX_HEROKU_X_REQUEST_START) ?? s.match(this.RX_NGINX_X_REQUEST_START)) !=
      null
    ) {
      return Time.at(rbStrToF(m.slice(1, 3).join("")) / 1000);
    } else if ((m = s.match(this.RX_APACHE_X_REQUEST_START)) != null) {
      return Time.at(rbStrToF(m[1]) / 1_000_000);
    }
    return null;
  }

  static _isRequestHasBody(env: RackEnv): boolean {
    if (env["HTTP_TRANSFER_ENCODING"] === "chunked") return true;
    if (env["CONTENT_LENGTH"] == null) return false;
    if (toI(env["CONTENT_LENGTH"]) === 0) return false;
    return true;
  }

  static _setStateBang(env: RackEnv, state: State): void {
    if (!this.VALID_STATES.includes(state)) {
      throw new RuntimeError(`Invalid state: ${rbInspect(state)}`);
    }
    (env[this.ENV_INFO_KEY] as RequestDetails).state = state;
    this.notifyStateChangeObservers(env);
  }

  private static _stateChangeObservers = new Map<unknown, (env: RackEnv) => unknown>();

  static registerStateChangeObserver(id: unknown, callback: (env: RackEnv) => unknown): unknown {
    if (this._stateChangeObservers.has(id)) {
      throw new RuntimeError(`An observer with the id ${rbInspect(id)} is already set.`);
    }
    if (callback == null) throw new ArgumentError("A callback block is required.");
    this._stateChangeObservers.set(id, callback);
    return callback;
  }

  static unregisterStateChangeObserver(id: unknown): unknown {
    const observer = this._stateChangeObservers.get(id) ?? null;
    this._stateChangeObservers.delete(id);
    return observer;
  }

  /** @internal */
  protected static notifyStateChangeObservers(env: RackEnv): void {
    for (const observer of [...this._stateChangeObservers.values()]) observer.call(null, env);
  }
}

Rack.Timeout = Timeout;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Timeout?: typeof Timeout;
  }
}
