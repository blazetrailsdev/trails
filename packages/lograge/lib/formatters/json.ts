import { SafeJson } from "./helpers/safe-json.js";

export class Json {
  call(data: Record<string, unknown>): string {
    return SafeJson.dump(data);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Json, null, "Lograge::Formatters::Json"]]);
