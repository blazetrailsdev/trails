import type { NotificationEvent as Event } from "@blazetrails/activesupport";
import { round, toF } from "@blazetrails/ruby-compat/numeric";
import { Base } from "./base.js";

export class ActionCable extends Base {
  performAction(event: Event): void {
    this._processMainEvent(event);
  }

  subscribe(event: Event): void {
    this._processMainEvent(event);
  }

  unsubscribe(event: Event): void {
    this._processMainEvent(event);
  }

  connect(event: Event): void {
    this._processMainEvent(event);
  }

  disconnect(event: Event): void {
    this._processMainEvent(event);
  }

  /** @internal */
  protected override _initialData(payload: Record<string, unknown>): Record<string, unknown> {
    return {
      method: null,
      path: null,
      format: null,
      params: payload.data,
      controller: payload.channelClass ?? payload.connectionClass,
      action: payload.action,
    };
  }

  /** @internal */
  protected override _defaultStatus(): number {
    return 200;
  }

  /** @internal */
  protected override _extractRuntimes(
    event: Event,
    _payload: Record<string, unknown>,
  ): Record<string, unknown> {
    return { duration: round(toF(event.duration), 2) };
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ActionCable, null, "Lograge::LogSubscribers::ActionCable"]]);
