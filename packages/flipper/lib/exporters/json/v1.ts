import { transformValues } from "@blazetrails/ruby-compat/hash";
import type { Adapter } from "../../adapter.js";
import { Typecast } from "../../typecast.js";
import { Export } from "./export.js";

export class V1 {
  static readonly VERSION = 1;

  async call(adapter: Adapter): Promise<Export> {
    const features = transformValues(await adapter.getAll(), (gates) =>
      Object.fromEntries(
        Object.entries(gates).map(([key, value]) => [
          key,
          value instanceof Set ? [...value] : value,
        ]),
      ),
    );

    const json = Typecast.toJSON({
      version: V1.VERSION,
      features,
    });

    return new Export({ contents: json, version: V1.VERSION });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => V1, null, "Flipper::Exporters::Json::V1"]]);
