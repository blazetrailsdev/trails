import { Rack } from "@blazetrails/rack";
import { Time } from "@blazetrails/date";
import { rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { fixDiv, fixMod } from "@blazetrails/ruby-compat/numeric";
import { rbModName, rbObjClass, rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";

import { BaseProxy } from "./base-proxy.js";

/** @noRailsEquivalent PERMANENT */
export interface Store {
  read?(key: string): unknown;
  write?(key: string, value: unknown, options?: { expiresIn?: number }): unknown;
  increment?(key: string, amount: number, options?: { expiresIn?: number }): unknown;
  delete?(key: string): unknown;
  deleteMatched?(matcher: RegExp): unknown;
}

export class Cache {
  prefix!: string;
  /** @internal */
  private _lastEpochTime?: number;
  /** @internal */
  private _store!: Store | null;

  get lastEpochTime(): number | undefined {
    return this._lastEpochTime;
  }

  static defaultStore(): Store | null {
    const Trails = (TopLevel as { Trails?: { cache?: Store | null } }).Trails;
    if (Trails !== undefined && rbObjRespondTo(Trails, "cache")) {
      return Trails.cache ?? null;
    }
    return null;
  }

  protected constructor() {}

  static async new<T extends Cache>(
    this: { prototype: T; defaultStore(): Store | null },
    options: { store?: Store | null } = {},
  ): Promise<T> {
    const cache = rbClassNewInstance(this);
    await cache.setStore(Object.hasOwn(options, "store") ? options.store! : this.defaultStore());
    cache.prefix = "rack::attack";
    return cache;
  }

  get store(): Store | null {
    return this._store;
  }

  async setStore(store: object | null): Promise<Store | null> {
    const proxy = await BaseProxy.lookup(store);
    return (this._store = proxy != null ? (new proxy(store) as Store) : store);
  }

  async count(unprefixedKey: string, period: number): Promise<number> {
    const [key, expiresIn] = this.keyAndExpiry(unprefixedKey, period);
    return await this.doCount(key, expiresIn);
  }

  async read(unprefixedKey: string): Promise<unknown> {
    this.enforceStorePresenceBang();
    this.enforceStoreMethodPresenceBang("read");

    return await this.store!.read!(`${this.prefix}:${unprefixedKey}`);
  }

  async write(unprefixedKey: string, value: unknown, expiresIn: number): Promise<unknown> {
    return await this.store!.write!(`${this.prefix}:${unprefixedKey}`, value, { expiresIn });
  }

  async resetCount(unprefixedKey: string, period: number): Promise<unknown> {
    const [key] = this.keyAndExpiry(unprefixedKey, period);
    return await this.store!.delete!(key);
  }

  async delete(unprefixedKey: string): Promise<unknown> {
    return await this.store!.delete!(`${this.prefix}:${unprefixedKey}`);
  }

  async resetBang(): Promise<unknown> {
    if (rbObjRespondTo(this.store, "deleteMatched")) {
      return await this.store!.deleteMatched!(new RegExp(`${this.prefix}*`));
    } else {
      throw new Rack.Attack!.IncompatibleStoreError(
        `Configured store ${rbModName(rbObjClass(this.store))} doesn't respond to #delete_matched method`,
      );
    }
  }

  /** @internal */
  private keyAndExpiry(unprefixedKey: string, period: number): [string, number] {
    this._lastEpochTime = Time.now().toI();
    const expiresIn = Math.trunc(period - fixMod(this._lastEpochTime, period) + 1);
    return [
      `${this.prefix}:${Math.trunc(fixDiv(this._lastEpochTime, period))}:${unprefixedKey}`,
      expiresIn,
    ];
  }

  /** @internal */
  private async doCount(key: string, expiresIn: number): Promise<number> {
    this.enforceStorePresenceBang();
    this.enforceStoreMethodPresenceBang("increment");

    const result = (await this.store!.increment!(key, 1, { expiresIn })) as number | null;

    if (result == null) {
      this.enforceStoreMethodPresenceBang("write");

      await this.store!.write!(key, 1, { expiresIn });
    }
    return result != null && (result as unknown) !== false ? result : 1;
  }

  /** @internal */
  private enforceStorePresenceBang(): void {
    if (this.store == null) {
      throw new Rack.Attack!.MissingStoreError();
    }
  }

  /** @internal */
  private enforceStoreMethodPresenceBang(methodName: string): void {
    if (!rbObjRespondTo(this.store, methodName)) {
      throw new Rack.Attack!.MisconfiguredStoreError(
        `Configured store ${rbModName(rbObjClass(this.store))} doesn't respond to #${methodName} method`,
      );
    }
  }
}
