import { DateTimeType, type DateTimeCastResult } from "@blazetrails/activemodel";
import { rbFSend } from "@blazetrails/ruby-compat/object";

export class DateTime extends DateTimeType {
  override serialize(value: unknown): unknown {
    const time = super.serialize(value);
    return time == null ? null : rbFSend(rbFSend(time, "utc"), "iso8601", 9);
  }

  override castValue(value: unknown): DateTimeCastResult | null {
    const time = super.castValue(value);
    return time == null ? null : (rbFSend(time, "toTime") as DateTimeCastResult);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => DateTime, null, "Kredis::Type::DateTime"]]);
