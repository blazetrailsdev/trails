import type { Pool } from "generic-pool";
import type { Client } from "memjs";
import { Rack } from "@blazetrails/rack";
import { inherited } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import { BaseProxy } from "../base-proxy.js";

type Options = { expiresIn?: number };

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface DalliProxy extends Pick<Pool<Client>, "use"> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DalliProxy extends BaseProxy {
  static {
    BaseProxy[inherited](this);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static _Dalli?: typeof import("memjs");

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static _ConnectionPool?: typeof import("generic-pool");

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  static override async isHandle(store: unknown): Promise<boolean> {
    if (DalliProxy._Dalli === undefined) {
      await Rack.Attack!.loadPath.dalli().catch((error: { code?: string }) => {
        if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
        return null;
      });
    }
    const Dalli = DalliProxy._Dalli;
    if (Dalli === undefined) return false;

    if (DalliProxy._ConnectionPool === undefined) {
      await Rack.Attack!.loadPath.connection_pool().catch((error: { code?: string }) => {
        if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
        return null;
      });
    }
    const ConnectionPool = DalliProxy._ConnectionPool;
    if (ConnectionPool !== undefined && store instanceof ConnectionPool.Pool) {
      return await (store as Pool<unknown>).use(async (conn) => conn instanceof Dalli.Client);
    } else {
      return store instanceof Dalli.Client;
    }
  }

  constructor(client: unknown) {
    super(client);
    this.stubWithIfMissing();
  }

  async read(key: string): Promise<string | null> {
    return await this.rescuing(() =>
      this.use(async (client) => (await client.get(key)).value?.toString() ?? null),
    );
  }

  async write(key: string, value: unknown, options: Options = {}): Promise<boolean | null> {
    return await this.rescuing(() =>
      this.use((client) =>
        client.set(key, String(value), {
          expires: Object.hasOwn(options, "expiresIn") ? options.expiresIn : 0,
        }),
      ),
    );
  }

  async increment(key: string, amount: number, options: Options = {}): Promise<number | null> {
    return await this.rescuing(() =>
      this.use(
        async (client) =>
          (
            await client.increment(key, amount, {
              expires: Object.hasOwn(options, "expiresIn") ? options.expiresIn : 0,
              initial: amount,
            })
          ).value,
      ),
    );
  }

  async delete(key: string): Promise<boolean | null> {
    return await this.rescuing(() => this.use((client) => client.delete(key)));
  }

  /** @internal */
  private stubWithIfMissing(): void {
    if (!rbObjRespondTo(this.__getobj__(), "use")) {
      Object.defineProperty(this, "use", {
        configurable: true,
        writable: true,
        value: async <T>(block: (client: Client) => T | Promise<T>): Promise<T> =>
          await block(this.__getobj__() as Client),
      });
    }
  }

  /** @internal */
  private async rescuing<T>(block: () => Promise<T>): Promise<T | null> {
    try {
      return await block();
    } catch (error) {
      if (
        error instanceof Error &&
        (error.constructor === Error || error instanceof AggregateError)
      ) {
        return null;
      }
      throw error;
    }
  }
}
