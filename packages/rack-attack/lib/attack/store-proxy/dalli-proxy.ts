import type { ConnectionPool } from "@blazetrails/connection-pool";
import type { Client } from "@blazetrails/dalli";
import { Rack } from "@blazetrails/rack";
import { inherited } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import { BaseProxy } from "../base-proxy.js";

type Options = { expiresIn?: number };

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface DalliProxy extends Pick<ConnectionPool<Client>, "with"> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DalliProxy extends BaseProxy {
  static {
    BaseProxy[inherited](this);
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static _Dalli?: typeof import("@blazetrails/dalli");

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static _ConnectionPool?: typeof import("@blazetrails/connection-pool").ConnectionPool;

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
    if (ConnectionPool !== undefined && store instanceof ConnectionPool) {
      return await store.with((conn) => conn instanceof Dalli.Client);
    } else {
      return store instanceof Dalli.Client;
    }
  }

  constructor(client: unknown) {
    super(client);
    this.stubWithIfMissing();
  }

  async read(key: string): Promise<unknown> {
    return await this.rescuing(() => this.with((client) => client.get(key)));
  }

  /** @inventedArm String — CONVERGEABLE rack-attack-dalli-proxy-write-converges-on-dalli5-release */
  async write(key: string, value: unknown, options: Options = {}): Promise<number | false | null> {
    return await this.rescuing(() =>
      this.with((client) =>
        client.set(
          key,
          String(value),
          Object.hasOwn(options, "expiresIn") ? options.expiresIn : 0,
          {
            raw: true,
          },
        ),
      ),
    );
  }

  async increment(
    key: string,
    amount: number,
    options: Options = {},
  ): Promise<number | bigint | false | null> {
    return await this.rescuing(() =>
      this.with((client) =>
        client.incr(
          key,
          amount,
          Object.hasOwn(options, "expiresIn") ? options.expiresIn : 0,
          amount,
        ),
      ),
    );
  }

  async delete(key: string): Promise<boolean | null> {
    return await this.rescuing(() => this.with((client) => client.delete(key)));
  }

  /** @internal */
  private stubWithIfMissing(): void {
    if (!rbObjRespondTo(this.__getobj__(), "with")) {
      Object.defineProperty(this, "with", {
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
      if (!(error instanceof DalliProxy._Dalli!.DalliError)) throw error;
      return null;
    }
  }
}
