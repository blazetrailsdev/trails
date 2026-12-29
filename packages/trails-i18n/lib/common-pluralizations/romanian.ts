/* eslint-disable blazetrails/ruby-compat-native-required -- the remainder of a Float or a BigDecimal is an object, which Array#include? compares by `==` */
import { aryIncludes } from "@blazetrails/ruby-compat/array";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { numericModulo } from "@blazetrails/ruby-compat/numeric";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { Range } from "@blazetrails/ruby-compat/range";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";

export class Romanian {
  static readonly FROM_1_TO_19: readonly number[] = Object.freeze(new Range(1, 19).toA());

  static rule(): (n: unknown) => string {
    return (n) => {
      if (!rbObjIsKindOf(n, rbCNumeric)) return ":other";

      if (rbEqual(n, 1)) {
        return ":one";
      } else if (rbEqual(n, 0) || aryIncludes(Romanian.FROM_1_TO_19, numericModulo(n, 100))) {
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
