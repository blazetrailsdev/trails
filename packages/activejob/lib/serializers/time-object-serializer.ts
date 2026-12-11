import { DateTime } from "@blazetrails/date";
import { Serializers } from "../namespaces.js";
import { ObjectSerializer } from "./object-serializer.js";

export class TimeObjectSerializer extends ObjectSerializer {
  static readonly NANO_PRECISION = 9;

  /** @inventedArm if — PERMANENT */
  serialize(
    time:
      | { iso8601(fractionDigits?: number): string }
      | Temporal.PlainDateTime
      | Temporal.ZonedDateTime,
  ): Record<string, unknown> {
    let rbTime = time;
    if (!("iso8601" in rbTime)) rbTime = new DateTime(rbTime);
    return super.serialize({ value: rbTime.iso8601(TimeObjectSerializer.NANO_PRECISION) });
  }
}
Serializers.TimeObjectSerializer = TimeObjectSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => TimeObjectSerializer, null, "ActiveJob::Serializers::TimeObjectSerializer"],
]);
