import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { VERSION } from "./version.js";

export class Config {
  lettersLocation!: string | Pathname;
}

let _config: Config | null = null;

export const LetterOpenerWeb = {
  name: "LetterOpenerWeb",

  config(): Config {
    if (_config == null) {
      _config = new Config();
      _config.lettersLocation = TopLevel.Trails!.root()!.join("tmp", "letter_opener");
    }
    return _config;
  },

  configure(block?: (config: Config) => unknown): unknown {
    if (block) return block(LetterOpenerWeb.config());
    return null;
  },

  resetBang(): void {
    _config = null;
  },
} as {
  name: string;
  config(): Config;
  configure(block?: (config: Config) => unknown): unknown;
  resetBang(): void;
  trailtieRoutesUrlHelpers?(
    includePathHelpers?: boolean,
  ): Record<string, (...args: unknown[]) => string>;
};

constSet(TopLevel, "LetterOpenerWeb", LetterOpenerWeb);
constSet(LetterOpenerWeb, "VERSION", VERSION);
