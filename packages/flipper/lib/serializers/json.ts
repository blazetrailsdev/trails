import { JSON } from "@blazetrails/ruby-compat/json";

export class Json {
  static serialize(source: unknown): string | null {
    if (source == null) return null;
    return JSON.generate(source);
  }

  static deserialize(source: string | Uint8Array | null | undefined): unknown {
    if (source == null) return null;
    return JSON.parse(source);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Json, null, "Flipper::Serializers::Json"]]);
