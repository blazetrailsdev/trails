import { ActiveSupport } from "@blazetrails/activesupport";
import { numericAbs, toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

export const fr: Record<string, unknown> = {
  number: {
    nth: {
      ordinals: (_key: unknown, { number }: { number: unknown }) => {
        if (numericAbs(toI(number)) === 1) {
          return "er";
        } else {
          return "e";
        }
      },

      ordinalized: (_key: unknown, { number }: { number: unknown }) =>
        `${rbObjAsString(number)}${ActiveSupport.Inflector.ordinal(number as number)}`,
    },
  },
};
