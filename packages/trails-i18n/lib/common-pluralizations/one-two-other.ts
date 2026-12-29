import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";

export class OneTwoOther {
  static rule(): (n: unknown) => string {
    return (n) => {
      switch (true) {
        case rbEqq(1, n):
          return ":one";
        case rbEqq(2, n):
          return ":two";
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
            keys: [Symbol.for("one"), Symbol.for("two"), Symbol.for("other")],
            rule: this.rule(),
          },
        },
      },
    };
  }
}
