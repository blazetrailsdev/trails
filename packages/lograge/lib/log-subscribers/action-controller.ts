import {
  IsolatedExecutionState,
  type NotificationEvent as Event,
} from "@blazetrails/activesupport";
import { round, toF } from "@blazetrails/ruby-compat/numeric";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Base } from "./base.js";

export class ActionController extends Base {
  processAction(event: Event): void {
    this._processMainEvent(event);
  }

  redirectTo(event: Event): void {
    IsolatedExecutionState.set("lograge_location", event.payload.location);
  }

  unpermittedParameters(event: Event): void {
    if (IsolatedExecutionState.get("lograge_unpermitted_params") == null) {
      IsolatedExecutionState.set("lograge_unpermitted_params", []);
    }
    IsolatedExecutionState.get<unknown[]>("lograge_unpermitted_params")!.push(
      ...(event.payload.keys as unknown[]),
    );
  }

  /** @internal */
  protected override _initialData(payload: Record<string, unknown>): Record<string, unknown> {
    return {
      method: payload.method,
      path: this._extractPath(payload),
      format: this._extractFormat(payload),
      controller: payload.controller,
      action: payload.action,
    };
  }

  /** @internal */
  protected _extractPath(payload: Record<string, unknown>): string {
    const path = payload.path as string;
    return this._stripQueryString(path);
  }

  /** @internal */
  protected _stripQueryString(path: string): string {
    const index = path.indexOf("?");
    return index !== -1 ? path.slice(0, index) : path;
  }

  /** @internal */
  protected _extractFormat(payload: Record<string, unknown>): unknown {
    const { format } = payload;
    return isSymbol(format) ? symbolToS(format) : format;
  }

  /** @internal */
  protected override _extractRuntimes(
    event: Event,
    payload: Record<string, unknown>,
  ): Record<string, unknown> {
    const data: Record<string, unknown> = { duration: round(toF(event.duration), 2) };
    if ("view_runtime" in payload) data.view = round(toF(payload.view_runtime), 2);
    if ("db_runtime" in payload) data.db = round(toF(payload.db_runtime), 2);
    return data;
  }

  /** @internal */
  protected override _extractLocation(): Record<string, unknown> {
    const location = IsolatedExecutionState.get<string | null>("lograge_location");
    if (location == null) return {};

    IsolatedExecutionState.set("lograge_location", null);
    return { location: this._stripQueryString(location) };
  }

  /** @internal */
  protected override _extractUnpermittedParams(): Record<string, unknown> {
    const unpermittedParams = IsolatedExecutionState.get("lograge_unpermitted_params");
    if (unpermittedParams == null) return {};

    IsolatedExecutionState.set("lograge_unpermitted_params", null);
    return { unpermitted_params: unpermittedParams };
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ActionController, null, "Lograge::LogSubscribers::ActionController"]]);
