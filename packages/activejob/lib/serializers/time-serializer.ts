import { Time } from "@blazetrails/date";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { Serializers } from "../namespaces.js";
import { TimeObjectSerializer } from "./time-object-serializer.js";

export class TimeSerializer extends TimeObjectSerializer {
  deserialize(hash: Record<string, unknown> | Map<string, unknown>): Time {
    return Time.iso8601(hashAref(hash, "value") as string);
  }

  klass(): typeof Time {
    return Time;
  }
}
Serializers.TimeSerializer = TimeSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TimeSerializer, null, "ActiveJob::Serializers::TimeSerializer"]]);
