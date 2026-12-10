export const Polish = {
  pluralFor(n = 0): string {
    const mod10 = ((n % 10) + 10) % 10;
    const mod100 = ((n % 100) + 100) % 100;

    if (n === 1) {
      return "one";
    } else if ([2, 3, 4].includes(mod10) && ![12, 13, 14].includes(mod100)) {
      return "few";
    } else if ([0, 1, 5, 6, 7, 8, 9].includes(mod10) || [12, 13, 14].includes(mod100)) {
      return "many";
    } else {
      return "other";
    }
  },
};
