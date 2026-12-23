export class Raw {
  call<T>(data: T): T {
    return data;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Raw, null, "Lograge::Formatters::Raw"]]);
