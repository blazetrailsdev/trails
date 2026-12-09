import { Gem } from "@blazetrails/ruby-compat/gem";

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

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => VERSION, null, "ActiveSupport::VERSION"]]);
