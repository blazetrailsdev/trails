import { Addressable as AddressableSeat } from "./namespaces.js";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";

const MAX_COMBINING_MARKS = 30;

const LONG_COMBINING_RUN = new RegExp(`([\\p{M}ﾞﾟ]{${MAX_COMBINING_MARKS + 1},})`, "u");

type Form = "nfc" | "nfd" | "nfkc" | "nfkd";

export const UnicodeNormalization = {
  MAX_COMBINING_MARKS,

  /** @missingRailsArgs join — PERMANENT */
  normalize(string: string, form: Form): string {
    if (!LONG_COMBINING_RUN.test(string)) return string.normalize(form.toUpperCase());

    return [...eachSlice(string.split(LONG_COMBINING_RUN), 2)]
      .map(([text, marks]) => `${text.normalize(form.toUpperCase())}${marks ?? ""}`)
      .join("");
  },
};

AddressableSeat.UnicodeNormalization = UnicodeNormalization;
