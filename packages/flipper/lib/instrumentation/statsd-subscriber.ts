import { Subscriber } from "./subscriber.js";

export interface StatsdClient {
  timing(metric: string, ms: number): unknown;
  increment(metric: string): unknown;
}

export class StatsdSubscriber extends Subscriber {
  static client: StatsdClient | null = null;

  override updateTimer(metric: string): unknown {
    return (this.constructor as typeof StatsdSubscriber).client?.timing(
      metric,
      Math.round(this._duration * 1_000),
    );
  }

  override updateCounter(metric: string): unknown {
    return (this.constructor as typeof StatsdSubscriber).client?.increment(metric);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StatsdSubscriber, null, "Flipper::Instrumentation::StatsdSubscriber"]]);
