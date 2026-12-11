import { Date, DateTime, dtNewByFrags } from "@blazetrails/date";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { Serializers } from "../namespaces.js";
import { TimeObjectSerializer } from "./time-object-serializer.js";

export class DateTimeSerializer extends TimeObjectSerializer {
  deserialize(hash: Record<string, unknown> | Map<string, unknown>): DateTime {
    return dtNewByFrags(Date._iso8601(hashAref(hash, "value") as string));
  }

  klass(): typeof DateTime {
    return DateTime;
  }
}
Serializers.DateTimeSerializer = DateTimeSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => DateTimeSerializer, null, "ActiveJob::Serializers::DateTimeSerializer"]]);
