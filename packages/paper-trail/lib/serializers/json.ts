import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import type { Attribute, Nodes } from "@blazetrails/arel";

export const JSON = {
  load(string: string | null): unknown {
    return ActiveSupportJSON.decode(string as string);
  },

  dump(object: unknown): string {
    return ActiveSupportJSON.encode(object);
  },

  whereObjectCondition(arelField: Attribute, field: string, value: unknown): Nodes.Node {
    const jsonValue = ActiveSupportJSON.encode(value);

    if (rbObjIsKindOf(value, rbCNumeric)) {
      return arelField
        .matches(`%"${field}":${jsonValue},%`)
        .or(arelField.matches(`%"${field}":${jsonValue}}%`));
    } else {
      return arelField.matches(`%"${field}":${jsonValue}%`);
    }
  },
};
