import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";

export class WestSlavic {
  static rule(): (n: unknown) => string {
    return (n) => {
      switch (true) {
        case rbEqq(1, n):
          return ":one";
        case rbEqq(2, n):
        case rbEqq(3, n):
        case rbEqq(4, n):
          return ":few";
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
            keys: [Symbol.for("one"), Symbol.for("few"), Symbol.for("other")],
            rule: this.rule(),
          },
        },
      },
    };
  }
}
