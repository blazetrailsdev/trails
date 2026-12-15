import { hashAref } from "@blazetrails/ruby-compat/hash";
import { Range } from "@blazetrails/ruby-compat/range";
import { ActiveJob, Serializers } from "../namespaces.js";
import { ObjectSerializer } from "./object-serializer.js";

export class RangeSerializer extends ObjectSerializer {
  serialize(range: Range): Record<string, unknown> {
    return super.serialize({
      begin: ActiveJob.Arguments.serializeArgument(range.begin),
      end: ActiveJob.Arguments.serializeArgument(range.end),
      exclude_end: range.excludeEnd,
    });
  }

  async deserialize(hash: Record<string, unknown> | Map<string, unknown>): Promise<Range> {
    return new Range(
      ...((await ActiveJob.Arguments.deserialize([
        hashAref(hash, "begin"),
        hashAref(hash, "end"),
      ])) as [unknown, unknown]),
      hashAref(hash, "exclude_end") as boolean,
    );
  }

  klass(): typeof Range {
    return Range;
  }
}
Serializers.RangeSerializer = RangeSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RangeSerializer, null, "ActiveJob::Serializers::RangeSerializer"]]);
