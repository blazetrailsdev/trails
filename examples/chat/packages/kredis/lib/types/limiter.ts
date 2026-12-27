import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Counter } from "./counter.js";

export class LimitExceeded extends StandardError {}

export class Limiter extends Counter {
  static readonly LimitExceeded = LimitExceeded;

  declare limit: number;

  poke(): Promise<number | true> {
    return this.failsafe({ returning: true as const }, () => {
      return this.increment();
    });
  }

  isExceeded(): Promise<boolean> {
    return this.failsafe({ returning: false }, async () => {
      return (await this.value()) >= this.limit;
    });
  }
}
