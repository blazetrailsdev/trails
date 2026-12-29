import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import { keys } from "@blazetrails/ruby-compat/hash";
import { NumberConverter } from "./number-converter.js";
import { NumberToRoundedConverter } from "./number-to-rounded-converter.js";
import { RoundingHelper } from "./rounding-helper.js";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { numericFloor } from "@blazetrails/ruby-compat/numeric";
import { I18n } from "../i18n.js";
import type { NumberToHumanOptions } from "../number-helper.js";

const DECIMAL_UNITS: Record<number, string> = {
  0: "unit",
  1: "ten",
  2: "hundred",
  3: "thousand",
  6: "million",
  9: "billion",
  12: "trillion",
  15: "quadrillion",
  "-1": "deci",
  "-2": "centi",
  "-3": "mili",
  "-6": "micro",
  "-9": "nano",
  "-12": "pico",
  "-15": "femto",
};

const INVERTED_DECIMAL_UNITS: Record<string, number> = {};
for (const [exp, name] of Object.entries(DECIMAL_UNITS)) {
  INVERTED_DECIMAL_UNITS[name] = Number(exp);
}

export class NumberToHumanConverter extends NumberConverter<NumberToHumanOptions> {
  static {
    this.namespace = "human";
    this.validateFloat = true;
  }

  convert(): string {
    this.number = new RoundingHelper(this.options).round(this.number);
    this.number = kernelFloat(this.number);

    const options = this.options;
    if (!("stripInsignificantZeros" in options)) {
      options.stripInsignificantZeros = true;
    }

    const units = this.opts.units;
    const exponent = this.calculateExponent(units);
    this.number = (this.number as number) / Math.pow(10, exponent);

    const roundedNumber = NumberToRoundedConverter.convert(this.number, options);
    const unit = this.determineUnit(units, exponent);
    return this.format().replaceAll("%n", roundedNumber).replaceAll("%u", String(unit)).trim();
  }

  private format(): string {
    return (
      (this.options.format as string) ||
      (this.translateInLocale("human.decimal_units.format") as string)
    );
  }

  private determineUnit(
    units: Record<string, string> | string | undefined,
    exponent: number,
  ): string {
    const exp = DECIMAL_UNITS[exponent];
    if (typeof units === "object" && units !== null && !Array.isArray(units)) {
      return units[exp] ?? "";
    }
    if (typeof units === "string") {
      return I18n.translate(`${units}.${exp}`, {
        locale: this.options.locale as string | undefined,
        count: Math.trunc(this.number as number),
      }) as string;
    }
    return this.translateInLocale(`human.decimal_units.units.${exp}`, {
      count: Math.trunc(this.number as number),
    }) as string;
  }

  private calculateExponent(units: Record<string, string> | string | undefined): number {
    const exponent =
      this.number !== 0 ? numericFloor(Math.log10(Math.abs(this.number as number))) : 0;
    return this.unitExponents(units).find((e) => exponent >= e) ?? 0;
  }

  private unitExponents(units: Record<string, string> | string | undefined): number[] {
    let hash: unknown;
    if (typeof units === "object" && units !== null && !Array.isArray(units)) {
      hash = units;
    } else if (typeof units === "string") {
      hash = I18n.translate(units, {
        locale: this.options.locale as string | undefined,
        raise: true,
      });
    } else if (units == null) {
      hash = this.translateInLocale("human.decimal_units.units", { raise: true });
    } else {
      throw new ArgumentError(":units must be a Hash or String translation scope.");
    }
    return sortBy(
      keys(hash as Record<string, unknown> | Map<string, unknown>)
        .map((eName) => INVERTED_DECIMAL_UNITS[rbObjAsString(eName)])
        .filter((e) => e !== undefined),
      (e) => -e,
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => NumberToHumanConverter, null, "ActiveSupport::NumberHelper::NumberToHumanConverter"],
]);
