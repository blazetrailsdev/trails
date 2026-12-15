import {
  BacktraceCleaner,
  classAttribute,
  LogSubscriber as BaseLogSubscriber,
  NotificationEvent as Event,
  TopLevel,
} from "@blazetrails/activesupport";
import { expandCacheKey } from "@blazetrails/activesupport/cache";
import { HTTP_STATUS_CODES } from "@blazetrails/rack";
import { Base } from "./base.js";
import { ExceptionWrapper } from "../action-dispatch/middleware/exception-wrapper.js";
import { round } from "@blazetrails/ruby-compat/numeric";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { rbInspect, rbObjAsString, rbObjClass } from "@blazetrails/ruby-compat/object";
import { ActionDispatch } from "../namespaces.js";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

const INTERNAL_PARAMS = ["controller", "action", "format", "_method", "only_path"];

export class LogSubscriber extends BaseLogSubscriber {
  declare static backtraceCleaner: BacktraceCleaner;
  declare backtraceCleaner: BacktraceCleaner;

  /** @internal */
  override get logger() {
    return Base.logger as BaseLogSubscriber["logger"];
  }

  startProcessing(event: Event): void {
    if (!this.logger?.isInfo?.()) return;

    const payload = event.payload as {
      controller: string;
      action: string;
      params: Record<string, unknown>;
      format?: string | null;
    };
    const params: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload.params)) {
      if (!INTERNAL_PARAMS.includes(k)) params[k] = v;
    }
    let format = payload.format;
    if (isSymbol(format)) format = symbolToS(format).toUpperCase();
    if (format == null) format = "*/*";

    this.info(`Processing by ${payload.controller}#${payload.action} as ${format}`);
    if (Object.keys(params).length !== 0) this.info(`  Parameters: ${rbInspect(params)}`);
  }

  processAction(event: Event): void {
    this.info(undefined, () => {
      const payload = event.payload as {
        status?: number | null;
        exception?: [string, string] | null;
      };
      const additions = Base.logProcessAction(payload);
      let status = payload.status;

      let exceptionClassName: string | undefined;
      if (status == null && (exceptionClassName = payload.exception?.[0]) != null) {
        status = ExceptionWrapper.statusCodeForException(exceptionClassName);
      }

      additions.push(`GC: ${round(event.gcTime, 1)}ms`);

      let message =
        `Completed ${rbObjAsString(status)} ${rbObjAsString(HTTP_STATUS_CODES[status!])} in ${Math.round(event.duration)}ms` +
        ` (${additions.join(" | ")})`;
      if (TopLevel.Trails?.env !== undefined && TopLevel.Trails.env.isDevelopment())
        message += "\n\n";

      return message;
    });
  }

  haltedCallback(event: Event): void {
    this.info(
      undefined,
      () => `Filter chain halted as ${rbInspect(event.payload.filter)} rendered or redirected`,
    );
  }

  rescueFromCallback(event: Event): void {
    const exception = event.payload.exception as Error;

    let exceptionBacktrace = excBacktrace(exception)?.[0];
    const root = TopLevel.Trails?.root?.();
    if (root != null) {
      const prefix = `${rbObjAsString(root)}/`;
      if (exceptionBacktrace?.startsWith(prefix)) {
        exceptionBacktrace = exceptionBacktrace.slice(prefix.length);
      }
    }

    this.info(
      undefined,
      () =>
        `rescue_from handled ${rbObjAsString(rbObjClass(exception))} (${exception.message}) - ${rbObjAsString(exceptionBacktrace)}`,
    );
  }

  sendFile(event: Event): void {
    this.info(
      undefined,
      () => `Sent file ${rbObjAsString(event.payload.path)} (${round(event.duration, 1)}ms)`,
    );
  }

  redirectTo(event: Event): void {
    this.info(undefined, () => `Redirected to ${rbObjAsString(event.payload.location)}`);

    let source: string | null;
    if (ActionDispatch.verboseRedirectLogs && (source = this.redirectSourceLocation()) != null) {
      this.info(undefined, () => `↳ ${source}`);
    }
  }

  sendData(event: Event): void {
    this.info(
      undefined,
      () => `Sent data ${rbObjAsString(event.payload.filename)} (${round(event.duration, 1)}ms)`,
    );
  }

  unpermittedParameters(event: Event): void {
    this.debug(undefined, () => {
      const unpermittedKeys = event.payload.keys as string[];
      const displayUnpermittedKeys = unpermittedKeys.map((e) => `:${e}`).join(", ");
      const context = Object.entries(event.payload.context as Record<string, unknown>)
        .map(([k, v]) => `${k}: ${rbObjAsString(v)}`)
        .join(", ");
      return this.color(
        `Unpermitted parameter${unpermittedKeys.length > 1 ? "s" : ""}: ${displayUnpermittedKeys}. Context: { ${context} }`,
        LogSubscriber.RED,
      );
    });
  }

  /** @internal */
  redirectSourceLocation(): string | null {
    return this.backtraceCleaner.firstCleanFrame();
  }

  writeFragment(event: Event): void {
    if (!Base.enableFragmentCacheLogging) return;
    const key = expandCacheKey(event.payload.key ?? event.payload.path);
    const humanName = "Write fragment";
    this.info(`${humanName} ${key} (${round(event.duration, 1)}ms)`);
  }

  readFragment(event: Event): void {
    if (!Base.enableFragmentCacheLogging) return;
    const key = expandCacheKey(event.payload.key ?? event.payload.path);
    const humanName = "Read fragment";
    this.info(`${humanName} ${key} (${round(event.duration, 1)}ms)`);
  }

  isExistFragment(event: Event): void {
    if (!Base.enableFragmentCacheLogging) return;
    const key = expandCacheKey(event.payload.key ?? event.payload.path);
    const humanName = "Exist fragment?";
    this.info(`${humanName} ${key} (${round(event.duration, 1)}ms)`);
  }

  expireFragment(event: Event): void {
    if (!Base.enableFragmentCacheLogging) return;
    const key = expandCacheKey(event.payload.key ?? event.payload.path);
    const humanName = "Expire fragment";
    this.info(`${humanName} ${key} (${round(event.duration, 1)}ms)`);
  }
}

classAttribute.call(LogSubscriber, "backtraceCleaner", { default: new BacktraceCleaner() });

LogSubscriber.subscribeLogLevel("start_processing", "info");
LogSubscriber.subscribeLogLevel("process_action", "info");
LogSubscriber.subscribeLogLevel("halted_callback", "info");
LogSubscriber.subscribeLogLevel("rescue_from_callback", "info");
LogSubscriber.subscribeLogLevel("send_file", "info");
LogSubscriber.subscribeLogLevel("redirect_to", "info");
LogSubscriber.subscribeLogLevel("send_data", "info");
LogSubscriber.subscribeLogLevel("unpermitted_parameters", "debug");
LogSubscriber.subscribeLogLevel("write_fragment", "info");
LogSubscriber.subscribeLogLevel("read_fragment", "info");
LogSubscriber.subscribeLogLevel("exist_fragment?", "info");
LogSubscriber.subscribeLogLevel("expire_fragment", "info");

LogSubscriber.attachTo("action_controller");
