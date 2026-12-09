import { Range } from "@blazetrails/ruby-compat/range";
export const Arabic = {
  pluralFor(n = 0): string {
    const mod100 = ((n % 100) + 100) % 100;

    if (n === 0) {
      return "zero";
    } else if (n === 1) {
      return "one";
    } else if (n === 2) {
      return "two";
    } else if (new Range(3, 10).toA().includes(mod100)) {
      return "few";
    } else if (new Range(11, 99).toA().includes(mod100)) {
      return "many";
    } else {
      return "other";
    }
  },
};
