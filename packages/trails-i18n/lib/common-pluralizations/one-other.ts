import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";

export class OneOther {
  static rule(): (n: unknown) => string {
    return (n) => (rbEqual(n, 1) ? ":one" : ":other");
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
