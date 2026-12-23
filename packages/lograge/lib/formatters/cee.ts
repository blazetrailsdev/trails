import { SafeJson } from "./helpers/safe-json.js";

export class Cee {
  call(data: Record<string, unknown>): string {
    return `@cee: ${SafeJson.dump(data)}`;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Cee, null, "Lograge::Formatters::Cee"]]);
