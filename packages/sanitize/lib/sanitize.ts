import { TopLevel } from "@blazetrails/ruby-compat/classpath";
import { constSet } from "@blazetrails/ruby-compat/include";

import { Config } from "./config.js";
import "./config/default.js";
import "./config/restricted.js";
import "./config/basic.js";
import "./config/relaxed.js";
import { VERSION } from "./version.js";

export class Sanitize {
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION: typeof VERSION = VERSION;
  static readonly Config: typeof Config = Config;
}
constSet(TopLevel, "Sanitize", Sanitize);
