import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./namespaces.js";
import * as m1 from "./unicode-normalization.js";
import * as m2 from "./uri.js";

defineConstants([
  [() => m1, "UnicodeNormalization", "Addressable::UnicodeNormalization"],
  [() => m2, "URI", "Addressable::URI"],
  [() => m2, "URI.CharacterClasses", "Addressable::URI::CharacterClasses"],
  [() => m2, "URI.CharacterClassesRegexps", "Addressable::URI::CharacterClassesRegexps"],
  [() => m2, "URI.InvalidURIError", "Addressable::URI::InvalidURIError"],
  [() => m2, "URI.NormalizeCharacterClasses", "Addressable::URI::NormalizeCharacterClasses"],
  [() => m0, "Addressable", "Namespaces::Addressable"],
]);
