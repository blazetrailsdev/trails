export const Romanian = {
  pluralFor(n = 0): string {
    const mod100 = ((n % 100) + 100) % 100;

    if (n === 1) {
      return "one";
    } else if (n === 0 || (mod100 >= 1 && mod100 <= 19)) {
      return "few";
    } else {
      return "other";
    }
  },
};
