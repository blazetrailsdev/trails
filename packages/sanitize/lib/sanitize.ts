import { TopLevel } from "@blazetrails/ruby-compat/classpath";
import { constSet } from "@blazetrails/ruby-compat/include";

import { Config } from "./config.js";
import "./config/default.js";
import "./config/restricted.js";
import "./config/basic.js";
import "./config/relaxed.js";
import { CSS } from "./css.js";
import { CleanAttribute, CleanElement } from "./transformers/clean-css.js";
import { VERSION } from "./version.js";

export class Sanitize {
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION: typeof VERSION = VERSION;
  static readonly Config: typeof Config = Config;
  static get CSS(): typeof CSS {
    return CSS;
  }
  /** @noRailsEquivalent PERMANENT */
  static readonly Transformers = {
    CSS: {
      get CleanAttribute(): typeof CleanAttribute {
        return CleanAttribute;
      },
      get CleanElement(): typeof CleanElement {
        return CleanElement;
      },
    },
  };

  static readonly REGEX_PROTOCOL = /^[ \t\r\n\f\v]*([^/#]*?)(?::|&#0*58|&#x0*3a)/i;
}
constSet(TopLevel, "Sanitize", Sanitize);
