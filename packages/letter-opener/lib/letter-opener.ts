import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Configuration } from "./configuration.js";

let _configuration: Configuration | null = null;

export const LetterOpener = {
  name: "LetterOpener",

  configuration(): Configuration {
    return (_configuration ??= new Configuration());
  },

  configure<T>(block: (config: Configuration) => T): T {
    return block(LetterOpener.configuration());
  },
};

constSet(TopLevel, "LetterOpener", LetterOpener);
