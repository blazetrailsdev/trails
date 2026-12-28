import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";

export class OneWithZeroOther {
  static rule(): (n: unknown) => string {
    return (n) => {
      switch (true) {
        case rbEqq(0, n):
        case rbEqq(1, n):
          return ":one";
        default:
          return ":other";
      }
    };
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
