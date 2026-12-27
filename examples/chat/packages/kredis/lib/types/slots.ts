import { toI } from "@blazetrails/ruby-compat/numeric";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { Proxy } from "./proxy.js";
import { Proxying } from "./proxying.js";

export class NotAvailable extends StandardError {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Slots extends Pick<Proxy, "incr" | "decr" | "get" | "del" | "isExists"> {}

export class Slots extends Proxying {
  static readonly NotAvailable = NotAvailable;

  static {
    this.proxying("incr", "decr", "get", "del", "isExists");
  }

  declare available: number;

  reserve(block?: () => unknown): Promise<boolean> {
    return this.failsafe({ returning: false }, async () => {
      if (block) {
        try {
          if (await this.reserve()) {
            await block();
            return true;
          } else {
            return false;
          }
        } finally {
          await this.release();
        }
      } else {
        if (await this.isAvailable()) {
          await this.incr();
          return true;
        } else {
          return false;
        }
      }
    });
  }

  async release(): Promise<boolean> {
    if ((await this.taken()) > 0) {
      await this.decr();
      return true;
    } else {
      return false;
    }
  }

  isAvailable(): Promise<boolean> {
    return this.failsafe({ returning: false }, async () => {
      return (await this.taken()) < this.available;
    });
  }

  reset(): Promise<number | null> {
    return this.del();
  }

  async taken(): Promise<number> {
    return toI(await this.get()) as number;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Slots, null, "Kredis::Types::Slots"],
  [() => NotAvailable, null, "Kredis::Types::Slots::NotAvailable"],
]);
