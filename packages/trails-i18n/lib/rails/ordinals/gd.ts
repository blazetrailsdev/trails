import { ActiveSupport } from "@blazetrails/activesupport";
import { numericAbs, toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

export const gd: Record<string, unknown> = {
  number: {
    nth: {
      ordinals: (_key: unknown, { number }: { number: unknown }) => {
        switch (numericAbs(toI(number))) {
          case 1:
            return "ᵈ";
          case 2:
            return "ⁿᵃ";
          case 3:
            return "ˢ";
          default:
            return "ᵐʰ";
        }
      },

      ordinalized: (_key: unknown, { number }: { number: unknown }) =>
        `${rbObjAsString(number)}${ActiveSupport.Inflector.ordinal(number as number)}`,
    },
  },
};
