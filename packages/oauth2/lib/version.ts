export const Version = { VERSION: "2.1.0" };

export const VERSION = Version.VERSION;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Version, null, "OAuth2::Version"]]);
