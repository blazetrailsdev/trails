export const OneUptoTwoOther = {
  pluralFor(n = 0): string {
    return n >= 0 && n < 2 ? "one" : "other";
  },
};
