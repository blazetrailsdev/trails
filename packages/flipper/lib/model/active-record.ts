import "../constants.model-active-record.generated.js";
import type { Base } from "@blazetrails/activerecord";
import { rbModName, rbObjAsString } from "@blazetrails/ruby-compat/object";

export const ActiveRecord = {
  flipperId(this: Base): string {
    return `${rbObjAsString(rbModName(this.constructor.baseClass))};${rbObjAsString(this.id)}`;
  },

  flipperProperties(this: Base): Record<string, unknown> {
    return { type: rbModName(this.constructor), ...this.attributes };
  },
};
