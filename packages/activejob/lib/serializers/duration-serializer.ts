import { toA } from "@blazetrails/ruby-compat/array";
import { Duration } from "@blazetrails/activesupport";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { ActiveJob, Serializers } from "../namespaces.js";
import { ObjectSerializer } from "./object-serializer.js";

export class DurationSerializer extends ObjectSerializer {
  serialize(duration: Duration): Record<string, unknown> {
    return super.serialize({
      value: duration.value,
      parts: ActiveJob.Arguments.serialize(toA(duration.parts)),
    });
  }

  async deserialize(hash: Record<string, unknown> | Map<string, unknown>): Promise<Duration> {
    const value = hashAref(hash, "value") as number;
    const parts = await ActiveJob.Arguments.deserialize(
      Object.fromEntries(hashAref(hash, "parts") as [string, unknown][]),
    );
    return new (this.klass())(value, Object.fromEntries(parts as [string, number][]));
  }

  klass(): typeof Duration {
    return Duration;
  }
}
Serializers.DurationSerializer = DurationSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => DurationSerializer, null, "ActiveJob::Serializers::DurationSerializer"]]);
