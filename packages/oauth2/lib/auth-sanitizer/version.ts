export const Version = { VERSION: "0.2.7" };

export const VERSION = Version.VERSION;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Version, null, "OAuth2::AUTH_SANITIZER::Version"]]);
