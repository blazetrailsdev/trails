import { rbModName } from "@blazetrails/ruby-compat/object";

export const RealModName = {
  realModName(mod: object): string | null {
    return rbModName(mod);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RealModName, null, "Zeitwerk::RealModName"]]);
