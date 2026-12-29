/* eslint-disable blazetrails/ruby-compat-native-required -- the remainder of a Float or a BigDecimal is an object, which Array#include? compares by `==` */
import { aryIncludes } from "@blazetrails/ruby-compat/array";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { numericModulo } from "@blazetrails/ruby-compat/numeric";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { Range } from "@blazetrails/ruby-compat/range";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";

export class EastSlavic {
  static readonly FROM_2_TO_4: readonly number[] = Object.freeze(new Range(2, 4).toA());
  static readonly FROM_5_TO_9: readonly number[] = Object.freeze(new Range(5, 9).toA());
  static readonly FROM_11_TO_14: readonly number[] = Object.freeze(new Range(11, 14).toA());
  static readonly FROM_12_TO_14: readonly number[] = Object.freeze(new Range(12, 14).toA());

  static rule(): (n: unknown) => string {
    return (n) => {
      if (!rbObjIsKindOf(n, rbCNumeric)) return ":other";

      const mod10 = numericModulo(n, 10);
      const mod100 = numericModulo(n, 100);

      if (rbEqual(mod10, 1) && !rbEqual(mod100, 11)) {
        return ":one";
      } else if (
        aryIncludes(EastSlavic.FROM_2_TO_4, mod10) &&
        !aryIncludes(EastSlavic.FROM_12_TO_14, mod100)
      ) {
        return ":few";
      } else if (
        rbEqual(mod10, 0) ||
        aryIncludes(EastSlavic.FROM_5_TO_9, mod10) ||
        aryIncludes(EastSlavic.FROM_11_TO_14, mod100)
      ) {
        return ":many";
      } else {
        return ":other";
      }
    };
  }

  static withLocale(locale: string): Record<string, Record<string, unknown>> {
    return {
      [locale]: {
        i18n: {
          plural: {
            keys: [Symbol.for("one"), Symbol.for("few"), Symbol.for("many"), Symbol.for("other")],
            rule: this.rule(),
          },
        },
      },
    };
  }
}
