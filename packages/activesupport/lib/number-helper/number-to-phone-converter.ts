import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { NumberConverter } from "./number-converter.js";
import type { NumberToPhoneOptions } from "../number-helper.js";
import { isBlank } from "../core-ext/object/blank.js";

export class NumberToPhoneConverter extends NumberConverter<NumberToPhoneOptions> {
  convert(): string {
    let str = rbObjDup(this.countryCode(this.opts.countryCode));
    str += this.convertToPhoneNumber(rbObjAsString(this.number).trim());
    str += this.phoneExt(this.opts.extension);
    return str;
  }

  private convertToPhoneNumber(number: string): string {
    if (this.opts.areaCode) {
      return this.convertWithAreaCode(number);
    } else {
      return this.convertWithoutAreaCode(number);
    }
  }

  private convertWithAreaCode(number: string): string {
    const defaultPattern = /(\d{1,3})(\d{3})(\d{4}$)/;
    number = number.replace(
      new RegExp(this.regexpPattern(defaultPattern), "g"),
      `($1) $2${this.delimiter.replace(/\$/g, "$$$$")}$3`,
    );
    return number;
  }

  private convertWithoutAreaCode(number: string): string {
    const defaultPattern = /(\d{0,3})(\d{3})(\d{4})$/;
    number = number.replace(
      new RegExp(this.regexpPattern(defaultPattern), "g"),
      (_match: string, ...captures: unknown[]) => {
        const groups = captures.slice(
          0,
          captures.findIndex((c) => typeof c === "number"),
        );
        const $1 = groups[0] as string | undefined;
        const [$2, $3] = [groups[1], groups[2]].map((g) => (g ?? "") as string);
        if ($1 == null) throw new NoMethodError("undefined method 'empty?' for nil");
        return $1 === ""
          ? `${$2}${this.delimiter}${$3}`
          : `${$1}${this.delimiter}${$2}${this.delimiter}${$3}`;
      },
    );
    return number;
  }

  private get delimiter(): string {
    return this.opts.delimiter ?? "-";
  }

  private countryCode(code: string | number | undefined): string {
    return isBlank(code) ? "" : `+${code}${this.delimiter}`;
  }

  private phoneExt(ext: string | number | undefined): string {
    return isBlank(ext) ? "" : ` x ${ext}`;
  }

  private regexpPattern(defaultPattern: RegExp): RegExp {
    return fetch<RegExp>(this.opts as Record<string, unknown>, "pattern", defaultPattern);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => NumberToPhoneConverter, null, "ActiveSupport::NumberHelper::NumberToPhoneConverter"],
]);
