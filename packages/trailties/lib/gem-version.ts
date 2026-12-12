import { Gem } from "@blazetrails/ruby-compat/gem";

export function gemVersion(): InstanceType<typeof Gem.Version> {
  return new Gem.Version(VERSION.STRING);
}

const MAJOR = 0;
const MINOR = 1;
const TINY = 0;
const PRE: string | null = "alpha0.12";

export const VERSION = {
  MAJOR,
  MINOR,
  TINY,
  PRE,
  STRING: [MAJOR, MINOR, TINY, PRE].filter((part) => part != null).join("."),
};

/** @noRailsEquivalent PERMANENT */
export const RAILS_VERSION = {
  MAJOR: 8,
  MINOR: 1,
  TINY: 4,
  PRE: "1",
  STRING: "8.1.4.1",
};
