import { Time } from "@blazetrails/date";
import { checkArity } from "@blazetrails/ruby-compat/string/support";

export class Now {
  static call(): Time {
    checkArity(arguments.length, 0, 0);
    return Time.now().utc();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Now, null, "Flipper::Expressions::Now"]]);
