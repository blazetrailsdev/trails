import "../../constants.telemetry-metric-storage.generated.js";
import { AtomicFixnum } from "@blazetrails/ruby-compat/concurrent/atomic-fixnum";
import { Map } from "@blazetrails/ruby-compat/concurrent/map";
import { Hash } from "@blazetrails/ruby-compat/hash";
import type { Metric } from "./metric.js";

export class MetricStorage {
  /** @internal */
  private _storage: Map<Metric, AtomicFixnum>;

  constructor() {
    this._storage = new Map((h, k) => h.set(k, new AtomicFixnum(0)));
  }

  increment(metric: Metric): number {
    return this._storage.get(metric)!.increment();
  }

  drain(): Hash<Metric, number> {
    const metrics = new Hash<Metric, number>();
    for (const metric of this._storage.keys()) {
      metrics.set(metric, this._storage.delete(metric)!.value);
    }
    return metrics.freeze();
  }

  isEmpty(): boolean {
    return this._storage.isEmpty();
  }
}
