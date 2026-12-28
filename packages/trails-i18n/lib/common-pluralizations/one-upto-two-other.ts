import { cmp } from "@blazetrails/ruby-compat/comparable";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";

export class OneUptoTwoOther {
  static rule(): (n: unknown) => string {
    return (n) =>
      rbObjIsKindOf(n, rbCNumeric) && (cmp(n, 0) ?? -1) >= 0 && (cmp(n, 2) ?? 1) < 0
        ? ":one"
        : ":other";
  }

  static withLocale(locale: string): Record<string, Record<string, unknown>> {
    return {
      [locale]: {
        i18n: {
          plural: {
            keys: [Symbol.for("one"), Symbol.for("other")],
            rule: this.rule(),
          },
        },
      },
    };
  }
}
