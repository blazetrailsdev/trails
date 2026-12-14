import { STRING_METHOD_TABLE } from "@blazetrails/ruby-compat/string/method-table";
import { deprecator } from "../../deprecator.js";
import { Multibyte } from "../../multibyte.js";
import { Chars } from "../../multibyte/chars.js";

export function mbChars(str: string): Chars {
  deprecator().warn(
    "String#mb_chars is deprecated and will be removed in Rails 8.2. " +
      "Use normal string methods instead.",
  );

  if (Multibyte.proxyClass() === Chars) {
    return new Chars(str, { deprecation: false });
  } else {
    return new (Multibyte.proxyClass())(str);
  }
}

export function isUtf8(str: string): boolean {
  return !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(str);
}

STRING_METHOD_TABLE.mbChars = (self) => mbChars(self.string);
STRING_METHOD_TABLE.isUtf8 = (self) => isUtf8(self.string);
