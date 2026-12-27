import { prepend, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import type { Redis } from "@blazetrails/redis";
import { DefaultValues, type DefaultValuesMethods } from "../default-values.js";
import type { Proxy } from "./proxy.js";
import { Proxying } from "./proxying.js";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

export interface Scalar
  extends DefaultValuesMethods, Pick<Proxy, "set" | "get" | "del" | "expire" | "expireat"> {}

export class Scalar extends Proxying {
  static {
    prepend(this, DefaultValues);

    this.proxying("set", "get", "isExists", "del", "expire", "expireat");
  }

  declare typed: string;
  declare expiresIn: number | null | undefined;

  protected constructor(redis: Redis, key: string, options: object = {}) {
    super(redis, key, options);
  }

  /** @inlinedFrom Kredis::DefaultValues#initialize kredis/v1.8.0/lib/kredis/default_values.rb:25-35 */
  static async new<T extends Scalar>(
    this: { prototype: T },
    redis: Redis,
    key: string,
    options: object = {},
  ): Promise<T> {
    const type = rbClassNewInstance(this, redis, key, options);

    if (rtest(await type.default)) {
      await type.watch(async () => {
        if (!(await type.isExists())) await type.setDefault();

        await type.unwatch();
      });
    }

    return type;
  }

  async setValue(value: unknown): Promise<unknown> {
    return this.set(this.typeToString(value, this.typed), { ex: this.expiresIn });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async value(): Promise<any> {
    const valueAfterCasting = this.stringToType(await this.get(), this.typed);

    if (valueAfterCasting == null) {
      return this.default;
    } else {
      return valueAfterCasting;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async toString(): Promise<any> {
    const value = await this.get();
    if (value != null) return value;
    const default_ = await this.default;
    return default_ == null ? null : rbObjAsString(default_);
  }

  isAssigned(): Promise<boolean | null> {
    return this.isExists();
  }

  clear(): Promise<number | null> {
    return this.del();
  }

  expireIn(seconds: unknown): Promise<unknown> {
    return this.expire(toI(seconds));
  }

  expireAt(datetime: unknown): Promise<unknown> {
    return this.expireat(toI(datetime));
  }

  /** @internal */
  async setDefault(): Promise<unknown> {
    return this.setValue(await this.default);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Scalar, null, "Kredis::Types::Scalar"]]);
