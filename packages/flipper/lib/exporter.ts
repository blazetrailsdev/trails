import { fetch } from "@blazetrails/ruby-compat/hash";
import { classModule } from "@blazetrails/ruby-compat/include";
import { V1 } from "./exporters/json/v1.js";

export class Exporter {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly FORMATTERS: Readonly<Record<string, ReadonlyMap<number, typeof V1>>> =
    Object.freeze({
      json: new Map([[1, V1]]),
    });

  static build({ format = "json", version = 1 }: { format?: string; version?: number } = {}): V1 {
    return new (
      fetch(fetch<Map<number, typeof V1>>(this.FORMATTERS, format), version) as typeof V1
    )();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Exporter, null, "Flipper::Exporter"]]);
