import { include, type Included } from "@blazetrails/ruby-compat/include";
import {
  greaterThanOrEqual,
  lessThanOrEqual,
  Comparable,
} from "@blazetrails/ruby-compat/comparable";

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include Comparable`; the class/interface merge is how the mixin surfaces on the type side. */
export interface EarlyTime extends Included<typeof Comparable> {}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above. */
export class EarlyTime implements Comparable {
  static readonly instance = new EarlyTime();

  private constructor() {}

  // eslint-disable-next-line unused-imports/no-unused-vars
  compareTo(other: unknown): number {
    return -1;
  }

  toString(): string {
    return "<EARLY TIME>";
  }

  lessThanOrEqual = lessThanOrEqual;
  greaterThanOrEqual = greaterThanOrEqual;
}

include(EarlyTime, Comparable);

export const EARLY = EarlyTime.instance;
