import { fetch } from "@blazetrails/ruby-compat/hash";
import { classModule } from "@blazetrails/ruby-compat/include";
import { V1 } from "./exporters/json/v1.js";

export class Exporter {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly FORMATTERS: Readonly<Record<string, Readonly<Record<number, typeof V1>>>> =
    Object.freeze({
      json: {
        1: V1,
      },
    });

  static build({ format = "json", version = 1 }: { format?: string; version?: number } = {}): V1 {
    return new (fetch<typeof V1>(fetch(this.FORMATTERS, format), String(version)))();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Exporter, null, "Flipper::Exporter"]]);
