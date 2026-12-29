/* eslint-disable blazetrails/ruby-compat-native-required -- the remainder of a Float or a BigDecimal is an object, which Array#include? compares by `==` */
import { aryIncludes } from "@blazetrails/ruby-compat/array";
import { toD } from "@blazetrails/ruby-compat/big-decimal";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { numericModulo, toI } from "@blazetrails/ruby-compat/numeric";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { Range } from "@blazetrails/ruby-compat/range";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";

export class OneFewOther {
  static readonly FROM_2_TO_4: readonly number[] = Object.freeze(new Range(2, 4).toA());
  static readonly FROM_12_TO_14: readonly number[] = Object.freeze(new Range(12, 14).toA());

  static rule(): (n: unknown) => string {
    return (n) => {
      if (!rbObjIsKindOf(n, rbCNumeric)) return ":other";

      const frac = toD(n).mod(1);

      if (!frac.isZero()) {
        n = toI(frac.toString().split(".").at(-1));
      }

      const mod10 = numericModulo(n, 10);
      const mod100 = numericModulo(n, 100);

      if (rbEqual(mod10, 1) && !rbEqual(mod100, 11)) {
        return ":one";
      } else if (
        aryIncludes(OneFewOther.FROM_2_TO_4, mod10) &&
        !aryIncludes(OneFewOther.FROM_12_TO_14, mod100)
      ) {
        return ":few";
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
            keys: [Symbol.for("one"), Symbol.for("few"), Symbol.for("other")],
            rule: this.rule(),
          },
        },
      },
    };
  }
}
