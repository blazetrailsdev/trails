import { TopLevel } from "@blazetrails/ruby-compat/object";
import { VERSION } from "./version.js";
import type { CLI } from "./cli.js";
import type { Config } from "./config.js";
import type { Engine } from "./engine.js";
import type { TagHelpers } from "./tag-helpers.js";

export class ViteTrails {
  declare static CLI: typeof CLI;
  declare static Config: typeof Config;
  declare static Engine: typeof Engine;
  declare static TagHelpers: typeof TagHelpers;

  static readonly VERSION = VERSION;
}

TopLevel.ViteTrails = ViteTrails;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    ViteTrails?: typeof ViteTrails;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ViteTrails, null, "ViteRails"]]);
