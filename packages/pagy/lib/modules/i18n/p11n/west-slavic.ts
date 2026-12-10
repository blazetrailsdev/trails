export const WestSlavic = {
  pluralFor(n = 0): string {
    switch (n) {
      case 1:
        return "one";
      case 2:
      case 3:
      case 4:
        return "few";
      default:
        return "other";
    }
  },
};
