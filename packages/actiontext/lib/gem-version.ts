import { Gem } from "@blazetrails/ruby-compat/gem";
import { ActionText } from "./action-text.js";

export function gemVersion(): InstanceType<typeof Gem.Version> {
  return new Gem.Version(VERSION.STRING);
}

const MAJOR = 8;
const MINOR = 1;
const TINY = 4;
const PRE: string | null = "1";

export const VERSION = {
  MAJOR,
  MINOR,
  TINY,
  PRE,
  STRING: [MAJOR, MINOR, TINY, PRE].filter((p) => p != null).join("."),
};

ActionText.gemVersion = gemVersion;
