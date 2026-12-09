import { Range } from "@blazetrails/ruby-compat/range";
export const EastSlavic = {
  pluralFor(n = 0): string {
    const mod10 = ((n % 10) + 10) % 10;
    const mod100 = ((n % 100) + 100) % 100;

    if (mod10 === 1 && mod100 !== 11) {
      return "one";
    } else if (new Range(2, 4).toA().includes(mod10) && !new Range(12, 14).toA().includes(mod100)) {
      return "few";
    } else if (
      mod10 === 0 ||
      new Range(5, 9).toA().includes(mod10) ||
      new Range(11, 14).toA().includes(mod100)
    ) {
      return "many";
    } else {
      return "other";
    }
  },
};
