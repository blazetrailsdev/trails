import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Unicode } from "./multibyte/unicode.js";
import { I18n } from "./i18n.js";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

export const ALLOWED_ENCODINGS_FOR_TRANSLITERATE: readonly Encoding[] = Object.freeze([
  Encoding.UTF_8,
  Encoding.US_ASCII,
  Encoding.find("GB18030")!,
]);

export function transliterate(
  string: string,
  replacement = "?",
  { locale = null }: { locale?: string | null } = {},
): string {
  if (typeof string !== "string")
    throw new ArgumentError(`Can only transliterate strings. Received ${rbObjClassname(string)}`);
  if (!ALLOWED_ENCODINGS_FOR_TRANSLITERATE.includes(rbObjEncoding(string)))
    throw new ArgumentError(`Cannot transliterate strings with ${rbObjEncoding(string)} encoding`);
  // eslint-disable-next-line no-control-regex -- Ruby's `ascii_only?` (transliterate.rb:69)
  if (/^[\x00-\x7f]*$/.test(string)) return string;

  return I18n.transliterate(Unicode.tidyBytes(string).normalize("NFC"), {
    replacement,
    locale,
  }) as string;
}

export function parameterize(
  string: string,
  {
    separator = "-",
    preserveCase = false,
    locale = null,
  }: { separator?: string | null; preserveCase?: boolean; locale?: string | null } = {},
): string {
  separator ??= "";

  let parameterizedString = transliterate(string, "?", { locale });

  parameterizedString = parameterizedString.replace(/[^a-z0-9\-_]+/gi, separator);

<<<<<<< HEAD
  if (separator !== "") {
    let reDuplicateSeparator: RegExp;
    let reLeadingTrailingSeparator: RegExp;
    if (separator === "-") {
      reDuplicateSeparator = /-{2,}/g;
      reLeadingTrailingSeparator = /^-|-$/gi;
||||||| parent of 996815ccc0 (feat(activesupport): burn down time-and-numbers files to rails v8.1.4.1)
  if (separator !== null && separator !== "") {
    let reDuplicateSeparator: RegExp;
    let reLeadingTrailingSeparator: RegExp;
    if (separator === "-") {
      reDuplicateSeparator = /-{2,}/g;
      reLeadingTrailingSeparator = /^-|-$/gi;
=======
  if (separator !== "") {
    const reSep = regexpEscape(separator);
    if (separator.length === 1) {
      parameterizedString = parameterizedString.replace(new RegExp(`${reSep}+`, "g"), separator);
>>>>>>> 996815ccc0 (feat(activesupport): burn down time-and-numbers files to rails v8.1.4.1)
    } else {
      parameterizedString = parameterizedString.replace(new RegExp(`${reSep}{2,}`, "g"), separator);
    }
    if (parameterizedString.startsWith(separator)) {
      parameterizedString = parameterizedString.slice(separator.length);
    }
    if (parameterizedString.endsWith(separator)) {
      parameterizedString = parameterizedString.slice(0, -separator.length);
    }
  }

  if (!preserveCase) parameterizedString = parameterizedString.toLowerCase();
  return parameterizedString;
}
