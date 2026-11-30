import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { STRING_METHOD_TABLE } from "@blazetrails/ruby-compat/string/method-table";

import {
  camelize as inflectorCamelize,
  classify as inflectorClassify,
  pluralize as inflectorPluralize,
} from "../../inflector.js";

export function pluralize(
  str: string,
  count: number | string | null = null,
  locale = "en",
): string {
  if (typeof count === "string") locale = count;
  if (count === 1) {
    return str;
  } else {
    return inflectorPluralize(str, locale);
  }
}

export function camelize(str: string, firstLetter: "upper" | "lower" = "upper"): string {
  switch (firstLetter) {
    case "upper":
      return inflectorCamelize(str, true);
    case "lower":
      return inflectorCamelize(str, false);
    default:
      throw new ArgumentError("Invalid option, use either :upper or :lower.");
  }
}

export function classify(str: string): string {
  return inflectorClassify(str);
}

STRING_METHOD_TABLE.classify = (self) => classify(self.string);
STRING_METHOD_TABLE.pluralize = (self, count?: number | string | null, locale?: string) =>
  pluralize(self.string, count, locale);
STRING_METHOD_TABLE.camelize = (self, firstLetter?: "upper" | "lower") =>
  camelize(self.string, firstLetter);
