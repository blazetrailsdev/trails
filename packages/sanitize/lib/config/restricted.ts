import { constSet } from "@blazetrails/ruby-compat/include";

import { Config } from "../config.js";

declare module "../config.js" {
  namespace Config {
    let RESTRICTED: typeof import("./restricted.js").RESTRICTED;
  }
}

export const RESTRICTED: { readonly elements: readonly string[] } = Config.freezeConfig({
  elements: ["b", "em", "i", "strong", "u"],
});
constSet(Config, "RESTRICTED", RESTRICTED);
