import { rbClassSuperclass } from "@blazetrails/ruby-compat/object";
import type { AbstractModel, Base } from "./base.js";
import { ActiveRecord } from "./namespaces.js";

export function lookupAncestors(this: AbstractModel): Array<typeof Base> {
  let klass = this as typeof Base;
  const classes: Array<typeof Base> = [klass];
  if (klass === ActiveRecord.Base) return classes;

  while (!klass.isBaseClass()) {
    classes.push((klass = rbClassSuperclass(klass)!));
  }
  return classes;
}

export const Translation = {
  lookupAncestors,
  get i18nScope(): string {
    return "activerecord";
  },
};
