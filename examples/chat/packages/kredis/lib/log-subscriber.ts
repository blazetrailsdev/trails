import {
  LogSubscriber as BaseLogSubscriber,
  type NotificationEvent as Event,
} from "@blazetrails/activesupport";
import { round } from "@blazetrails/ruby-compat/numeric";

export class LogSubscriber extends BaseLogSubscriber {
  proxy(event: Event): void {
    this.debug(this._formattedIn(LogSubscriber.YELLOW, event, { type: "Proxy" }));
  }

  migration(event: Event): void {
    this.debug(this._formattedIn(LogSubscriber.YELLOW, event, { type: "Migration" }));
  }

  meta(event: Event): void {
    this.info(this._formattedIn(LogSubscriber.MAGENTA, event));
  }

  /** @internal */
  _formattedIn(
    color: string,
    event: Event,
    { type = null }: { type?: string | null } = {},
  ): string {
    return this.color(
      `  Kredis ${type ?? ""} (${round(event.duration, 1).toFixed(1)}ms)  ${event.payload.message}`,
      color,
      { bold: true },
    );
  }
}

LogSubscriber.attachTo("kredis");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LogSubscriber, null, "Kredis::LogSubscriber"]]);
