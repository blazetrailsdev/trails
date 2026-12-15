import {
  NotificationEvent as Event,
  StructuredEventSubscriber as BaseStructuredEventSubscriber,
  TopLevel,
} from "@blazetrails/activesupport";
import { expandCacheKey } from "@blazetrails/activesupport/cache";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { round } from "@blazetrails/ruby-compat/numeric";
import { rbModName, rbObjAsString, rbObjClass } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { ExceptionWrapper } from "../action-dispatch/middleware/exception-wrapper.js";

export class StructuredEventSubscriber extends BaseStructuredEventSubscriber {
  static readonly INTERNAL_PARAMS = ["controller", "action", "format", "_method", "only_path"];

  startProcessing(event: Event): void {
    const payload = event.payload;
    const params: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload.params as Record<string, unknown>)) {
      if (!StructuredEventSubscriber.INTERNAL_PARAMS.includes(k)) params[k] = v;
    }
    let format = payload.format as string | null | undefined;
    if (isSymbol(format)) format = symbolToS(format).toUpperCase();
    if (format == null) format = "*/*";

    this.emitEvent("action_controller.request_started", {
      controller: payload.controller,
      action: payload.action,
      format,
      params,
    });
  }

  processAction(event: Event): void {
    const payload = event.payload;
    let status = payload.status as number | null | undefined;

    let exceptionClassName: string | undefined;
    if (
      status == null &&
      (exceptionClassName = (payload.exception as [string, string] | null | undefined)?.[0]) != null
    ) {
      status = ExceptionWrapper.statusCodeForException(exceptionClassName);
    }

    const eventPayload: Record<string, unknown> = {
      controller: payload.controller,
      action: payload.action,
      status: status,
      ...this.additionsFor(payload),
      durationMs: round(event.duration, 2),
      gcTimeMs: round(event.gcTime, 1),
    };
    this.emitEvent(
      "action_controller.request_completed",
      Object.fromEntries(Object.entries(eventPayload).filter(([, v]) => v != null)),
    );
  }

  haltedCallback(event: Event): void {
    this.emitEvent("action_controller.callback_halted", { filter: event.payload.filter });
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

    this.emitEvent("action_controller.rescue_from_handled", {
      exceptionClass: rbModName(rbObjClass(exception)),
      exceptionMessage: exception.message,
      exceptionBacktrace,
    });
  }

  sendFile(event: Event): void {
    this.emitEvent("action_controller.file_sent", {
      path: event.payload.path,
      durationMs: round(event.duration, 1),
    });
  }

  redirectTo(event: Event): void {
    this.emitEvent("action_controller.redirected", { location: event.payload.location });
  }

  sendData(event: Event): void {
    this.emitEvent("action_controller.data_sent", {
      filename: event.payload.filename,
      durationMs: round(event.duration, 1),
    });
  }

  unpermittedParameters(event: Event): void {
    const unpermittedKeys = event.payload.keys;
    const { request: _request, ...context } = event.payload.context as Record<string, unknown>;

    this.emitDebugEvent("action_controller.unpermitted_parameters", { unpermittedKeys, context });
  }

  static {
    this.debugOnly("unpermitted_parameters");
  }

  writeFragment(event: Event): void {
    this.fragmentCache("write_fragment", event);
  }

  readFragment(event: Event): void {
    this.fragmentCache("read_fragment", event);
  }

  isExistFragment(event: Event): void {
    this.fragmentCache("exist_fragment?", event);
  }

  expireFragment(event: Event): void {
    this.fragmentCache("expire_fragment", event);
  }

  /** @internal */
  private fragmentCache(methodName: string, event: Event): void {
    const key = expandCacheKey(event.payload.key ?? event.payload.path);

    this.emitEvent("action_controller.fragment_cache", {
      method: `${methodName}`,
      key: key,
      durationMs: round(event.duration, 1),
    });
  }

  /** @internal */
  private additionsFor(payload: Record<string, unknown>): Record<string, unknown> {
    const additions: Record<string, unknown> = {};
    for (const key of ["view_runtime", "db_runtime", "queries_count", "cached_queries_count"]) {
      if (Object.hasOwn(payload, key)) additions[key] = payload[key];
    }
    return additions;
  }
}

StructuredEventSubscriber.attachTo("action_controller");
