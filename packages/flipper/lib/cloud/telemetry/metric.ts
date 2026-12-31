import "../../constants.telemetry-metric.generated.js";
import { Time } from "@blazetrails/date";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";

export class Metric {
  readonly key: string;
  readonly time: number;
  readonly result: unknown;

  constructor(key: string, result: unknown, time: Time | number = Time.now()) {
    this.key = key;
    this.result = result;
    this.time = Math.floor(Number(typeof time === "number" ? time : time.toI()) / 60) * 60;
  }

  asJson(options: { with?: Record<string, unknown> } = {}): Record<string, unknown> {
    const data: Record<string, unknown> = {
      key: rbObjAsString(this.key),
      time: this.time,
      result: this.result,
    };

    if (options.with) {
      Object.assign(data, options.with);
    }

    return data;
  }

  eql(other: unknown): boolean {
    return (
      this.constructor === (other as object | null)?.constructor &&
      this.key === (other as Metric).key &&
      this.time === (other as Metric).time &&
      this.result === (other as Metric).result
    );
  }
  declare equals: Metric["eql"];

  hash(): number {
    return rbHash([this.constructor, this.key, this.time, this.result]);
  }
}

Metric.prototype.equals = Metric.prototype.eql;
