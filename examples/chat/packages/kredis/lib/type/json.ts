import { ValueType } from "@blazetrails/activemodel";
import { JSON } from "@blazetrails/ruby-compat/json";

export class Json extends ValueType {
  override type(): string {
    return "json";
  }

  override castValue(value: unknown): unknown {
    return JSON.parse(value as string);
  }

  override serialize(value: unknown): unknown {
    return JSON.dump(value);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Json, null, "Kredis::Type::Json"]]);
