import { constDefined, inherited } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";

import { BaseProxy } from "../base-proxy.js";
import { RedisProxy } from "./redis-proxy.js";

type RedisStore = {
  get(key: string, options: { raw: boolean }): Promise<string | null>;
  set(key: string, value: string | number, options: { raw: boolean }): Promise<unknown>;
  setex(
    key: string,
    expiresIn: number,
    value: string | number,
    options: { raw: boolean },
  ): Promise<unknown>;
};

export class RedisStoreProxy extends RedisProxy {
  static {
    BaseProxy[inherited](this);
  }

  static override async isHandle(store: unknown): Promise<boolean> {
    return (
      constDefined(TopLevel, "Redis::Store") &&
      store instanceof (constGet(TopLevel, "Redis::Store") as abstract new () => unknown)
    );
  }

  override async read(key: string): Promise<string | null> {
    return await this.rescuing(() => (this as unknown as RedisStore).get(key, { raw: true }));
  }

  override async write(
    key: string,
    value: string | number,
    options: { expiresIn?: number } = {},
  ): Promise<unknown> {
    const expiresIn = options.expiresIn;
    if (expiresIn != null) {
      return await this.rescuing(() =>
        (this as unknown as RedisStore).setex(key, expiresIn, value, { raw: true }),
      );
    } else {
      return await this.rescuing(() =>
        (this as unknown as RedisStore).set(key, value, { raw: true }),
      );
    }
  }
}
