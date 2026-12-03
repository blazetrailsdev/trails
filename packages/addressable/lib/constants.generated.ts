import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./unicode-normalization.js";
import * as m1 from "./uri.js";

defineConstants([
  [() => m0, "UnicodeNormalization", "Addressable::UnicodeNormalization"],
  [() => m1, "URI", "Addressable::URI"],
  [() => m1, "URI.CharacterClasses", "Addressable::URI::CharacterClasses"],
  [() => m1, "URI.CharacterClassesRegexps", "Addressable::URI::CharacterClassesRegexps"],
  [() => m1, "URI.InvalidURIError", "Addressable::URI::InvalidURIError"],
  [() => m1, "URI.NormalizeCharacterClasses", "Addressable::URI::NormalizeCharacterClasses"],
]);
