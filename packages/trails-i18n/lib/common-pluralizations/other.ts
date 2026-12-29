export class Other {
  static rule(): (n: unknown) => string {
    return () => ":other";
  }

  static withLocale(locale: string): Record<string, Record<string, unknown>> {
    return {
      [locale]: {
        i18n: {
          plural: {
            keys: [Symbol.for("other")],
            rule: this.rule(),
          },
        },
      },
    };
  }
}
