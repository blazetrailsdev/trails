import { rbModName, rbObjAsString, rbObjClass } from "@blazetrails/ruby-compat/object";

export const Identifier = {
  flipperId(this: { id: unknown }): string {
    return `${rbObjAsString(rbModName(rbObjClass(this)))};${rbObjAsString(this.id)}`;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Identifier, null, "Flipper::Identifier"]]);
