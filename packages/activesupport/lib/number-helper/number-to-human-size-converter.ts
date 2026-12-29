import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { numericAbs, toI } from "@blazetrails/ruby-compat/numeric";
import { NumberConverter } from "./number-converter.js";
import { NumberToRoundedConverter } from "./number-to-rounded-converter.js";
import type { NumberToHumanSizeOptions } from "../number-helper.js";

const STORAGE_UNITS = ["byte", "kb", "mb", "gb", "tb", "pb", "eb", "zb"];

export class NumberToHumanSizeConverter extends NumberConverter<NumberToHumanSizeOptions> {
  static {
    this.namespace = "human";
    this.validateFloat = true;
  }

  convert(): string {
    this.number = kernelFloat(this.number);

    const options = this.options;
    if (!("stripInsignificantZeros" in options)) {
      options.stripInsignificantZeros = true;
    }

    let numberToFormat: string;
    if (this.smallerThanBase()) {
      numberToFormat = String(Math.trunc(this.number as number));
    } else {
      const humanSize = (this.number as number) / Math.pow(this.base(), this.exponent());
      numberToFormat = NumberToRoundedConverter.convert(humanSize, options);
    }
    return this.conversionFormat()
      .replaceAll("%n", numberToFormat)
      .replaceAll("%u", String(this.unit()));
  }

  private conversionFormat(): string {
    return this.translateNumberValueWithDefault("human.storage_units.format", {
      locale: this.options.locale as string | undefined,
      raise: true,
    }) as string;
  }

  private unit(): unknown {
    return this.translateNumberValueWithDefault(this.storageUnitKey(), {
      locale: this.options.locale as string | undefined,
      count: Math.trunc(this.number as number),
      raise: true,
    });
  }

  private storageUnitKey(): string {
    const keyEnd = this.smallerThanBase() ? "byte" : STORAGE_UNITS[this.exponent()];
    return `human.storage_units.units.${keyEnd}`;
  }

  private exponent(): number {
    const max = STORAGE_UNITS.length - 1;
    let exp = Math.trunc(Math.log(Math.abs(this.number as number)) / Math.log(this.base()));
    if (exp > max) exp = max;
    return exp;
  }

  private smallerThanBase(): boolean {
    return (numericAbs(toI(this.number)) as number) < this.base();
  }

  private base(): number {
    return 1024;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [
    () => NumberToHumanSizeConverter,
    null,
    "ActiveSupport::NumberHelper::NumberToHumanSizeConverter",
  ],
]);
