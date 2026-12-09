export const VERSION = {
  MAJOR: 8,
  MINOR: 1,
  TINY: 4,
  PRE: "1" as string | null,
  get STRING(): string {
    return [VERSION.MAJOR, VERSION.MINOR, VERSION.TINY, VERSION.PRE]
      .filter((p) => p != null)
      .join(".");
  },
};

export function gemVersion(): string {
  return VERSION.STRING;
}
