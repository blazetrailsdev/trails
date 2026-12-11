import { TimeWithZone, type TimeZone, zone } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { Serializers } from "../namespaces.js";
import { ObjectSerializer } from "./object-serializer.js";

export class TimeWithZoneSerializer extends ObjectSerializer {
  static readonly NANO_PRECISION = 9;

  serialize(timeWithZone: TimeWithZone): Record<string, unknown> {
    return super.serialize({
      value: timeWithZone.iso8601(TimeWithZoneSerializer.NANO_PRECISION),
      time_zone: (timeWithZone.timeZone as TimeZone).tzinfo.name,
    });
  }

  deserialize(hash: Record<string, unknown> | Map<string, unknown>): TimeWithZone | Time {
    return Time.iso8601(hashAref(hash, "value") as string).inTimeZone(
      hashAref(hash, "time_zone") ?? zone(),
    );
  }

  klass(): typeof TimeWithZone {
    return TimeWithZone;
  }
}
Serializers.TimeWithZoneSerializer = TimeWithZoneSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => TimeWithZoneSerializer, null, "ActiveJob::Serializers::TimeWithZoneSerializer"],
]);
