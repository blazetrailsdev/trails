import { Rack } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

import type { Cache } from "./cache.js";

export interface Fail2BanOptions {
  bantime?: number | { toI(): number };
  findtime?: number | { toI(): number };
  maxretry?: number;
}

export class Fail2Ban {
  static async filter(
    discriminator: unknown,
    options: Fail2BanOptions,
    block: () => unknown,
  ): Promise<boolean | null> {
    const bantime = options.bantime;
    if (bantime == null || (bantime as unknown) === false) {
      throw new ArgumentError("Must pass bantime option");
    }
    const findtime = options.findtime;
    if (findtime == null || (findtime as unknown) === false) {
      throw new ArgumentError("Must pass findtime option");
    }
    const maxretry = options.maxretry;
    if (maxretry == null || (maxretry as unknown) === false) {
      throw new ArgumentError("Must pass maxretry option");
    }

    if (await this.isBanned(discriminator)) {
      return true;
    } else {
      const result = await block();
      if (result != null && result !== false) {
        return await this.failBang(discriminator, bantime as number, findtime as number, maxretry);
      }
    }
    return null;
  }

  static async reset(discriminator: unknown, options: Fail2BanOptions): Promise<unknown> {
    const findtime = options.findtime;
    if (findtime == null || (findtime as unknown) === false) {
      throw new ArgumentError("Must pass findtime option");
    }
    const cache = await this.cache();
    await cache.resetCount(
      `${this.keyPrefix()}:count:${rbObjAsString(discriminator)}`,
      findtime as number,
    );
    return await cache.delete(`${this.keyPrefix()}:ban:${rbObjAsString(discriminator)}`);
  }

  static async isBanned(discriminator: unknown): Promise<boolean> {
    const banned = await (
      await this.cache()
    ).read(`${this.keyPrefix()}:ban:${rbObjAsString(discriminator)}`);
    return banned != null && banned !== false ? true : false;
  }

  /** @internal */
  protected static keyPrefix(): string {
    return "fail2ban";
  }

  /** @internal */
  protected static async failBang(
    discriminator: unknown,
    bantime: number,
    findtime: number,
    maxretry: number,
  ): Promise<boolean> {
    const count = await (
      await this.cache()
    ).count(`${this.keyPrefix()}:count:${rbObjAsString(discriminator)}`, findtime);
    if (count >= maxretry) {
      await this.banBang(discriminator, bantime);
    }

    return true;
  }

  /** @internal */
  protected static async banBang(discriminator: unknown, bantime: number): Promise<unknown> {
    return await (
      await this.cache()
    ).write(`${this.keyPrefix()}:ban:${rbObjAsString(discriminator)}`, 1, bantime);
  }

  /** @internal */
  protected static async cache(): Promise<Cache> {
    return await Rack.Attack!.cache();
  }
}
