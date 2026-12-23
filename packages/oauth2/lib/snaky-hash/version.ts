export const Version = { VERSION: "2.0.9" };

export const VERSION = Version.VERSION;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Version, null, "SnakyHash::Version"]]);
