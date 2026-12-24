export const VERSION = {
  MAJOR: 17,
  MINOR: 0,
  TINY: 1,
  PRE: null as string | null,

  get STRING(): string {
    return [this.MAJOR, this.MINOR, this.TINY, this.PRE].filter((part) => part != null).join(".");
  },

  toString(): string {
    return this.STRING;
  },
};
