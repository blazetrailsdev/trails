import type { NotificationEvent as Event } from "@blazetrails/activesupport";
import { RequestStore } from "@blazetrails/request-store";
import { round, toF } from "@blazetrails/ruby-compat/numeric";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Base } from "./base.js";

export class ActionController extends Base {
  processAction(event: Event): void {
    this.processMainEvent(event);
  }

  redirectTo(event: Event): void {
    RequestStore.store.logrageLocation = event.payload.location;
  }

  unpermittedParameters(event: Event): void {
    RequestStore.store.logrageUnpermittedParams ??= [];
    (RequestStore.store.logrageUnpermittedParams as unknown[]).push(
      ...(event.payload.keys as unknown[]),
    );
  }

  /** @internal */
  protected override initialData(payload: Record<string, unknown>): Record<string, unknown> {
    return {
      method: payload.method,
      path: this.extractPath(payload),
      format: this.extractFormat(payload),
      controller: payload.controller,
      action: payload.action,
    };
  }

  /** @internal */
  protected extractPath(payload: Record<string, unknown>): string {
    const path = payload.path as string;
    return this.stripQueryString(path);
  }

  /** @internal */
  protected stripQueryString(path: string): string {
    const index = path.indexOf("?");
    return index !== -1 ? path.slice(0, index) : path;
  }

  /** @internal */
  protected extractFormat(payload: Record<string, unknown>): unknown {
    const { format } = payload;
    return isSymbol(format) ? symbolToS(format) : format;
  }

  /** @internal */
  protected override extractRuntimes(
    event: Event,
    payload: Record<string, unknown>,
  ): Record<string, unknown> {
    const data: Record<string, unknown> = { duration: round(toF(event.duration), 2) };
    if ("view_runtime" in payload) data.view = round(toF(payload.view_runtime), 2);
    if ("db_runtime" in payload) data.db = round(toF(payload.db_runtime), 2);
    return data;
  }

  /** @internal */
  protected override extractLocation(): Record<string, unknown> {
    const location = RequestStore.store.logrageLocation as string | null | undefined;
    if (location == null) return {};

    RequestStore.store.logrageLocation = null;
    return { location: this.stripQueryString(location) };
  }

  /** @internal */
  protected override extractUnpermittedParams(): Record<string, unknown> {
    const unpermittedParams = RequestStore.store.logrageUnpermittedParams;
    if (unpermittedParams == null) return {};

    RequestStore.store.logrageUnpermittedParams = null;
    return { unpermitted_params: unpermittedParams };
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ActionController, null, "Lograge::LogSubscribers::ActionController"]]);
