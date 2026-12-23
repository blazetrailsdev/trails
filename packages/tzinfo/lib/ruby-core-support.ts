/** @internal */
export const RubyCoreSupport = {
  untaint<T>(o: T): T {
    return o;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RubyCoreSupport, null, "TZInfo::RubyCoreSupport"]]);
