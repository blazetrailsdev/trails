import { Counter } from "./counter.js";

export class Cycle extends Counter {
  declare values: unknown[];

  declare index: () => Promise<number>;

  static {
    this.prototype.index = Counter.prototype.value;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  override async value(): Promise<any> {
    return this.values[await this.index()] ?? null;
  }

  async next(): Promise<unknown> {
    return this.set(((await this.index()) + 1) % this.values.length);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Cycle, null, "Kredis::Types::Cycle"]]);
