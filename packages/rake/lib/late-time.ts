import { include, type Included } from "@blazetrails/ruby-compat/include";
import {
  greaterThanOrEqual,
  lessThanOrEqual,
  Comparable,
} from "@blazetrails/ruby-compat/comparable";

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include Comparable`; the class/interface merge is how the mixin surfaces on the type side. */
export interface LateTime extends Included<typeof Comparable> {}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above. */
export class LateTime implements Comparable {
  static readonly instance = new LateTime();

  private constructor() {}

  // eslint-disable-next-line unused-imports/no-unused-vars
  compareTo(other: unknown): number {
    return 1;
  }

  toString(): string {
    return "<LATE TIME>";
  }

  lessThanOrEqual = lessThanOrEqual;
  greaterThanOrEqual = greaterThanOrEqual;
}

include(LateTime, Comparable);

export const LATE = LateTime.instance;
