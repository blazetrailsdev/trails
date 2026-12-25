import { type Multi, RedisClient } from "@blazetrails/redis-client";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { Client } from "../client.js";
import type { CommandHost, Key } from "../commands.js";
import { ConnectionError } from "../errors.js";
import { MultiConnection } from "../multi-connection-slot.js";
import type { MultiConnection as MultiConnectionType } from "../pipeline.js";

type TransactionsHost = CommandHost & {
  synchronize<T>(block: (client: RedisClient) => T | Promise<T>): Promise<T>;
  unwatch(): Promise<string>;
};

export const Transactions = {
  async multi(
    this: TransactionsHost,
    block?: (transaction: MultiConnectionType) => unknown,
  ): Promise<unknown[] | null> {
    try {
      return await this.synchronize((client) =>
        client.multi({}, (rawTransaction: Multi) => {
          const transaction = new MultiConnection(rawTransaction, [], { client });
          if (typeof block !== "function") throw new LocalJumpError("no block given (yield)");
          return block(transaction);
        }),
      );
    } catch (error) {
      if (!(error instanceof RedisClient.Error)) throw error;
      Client.translateErrorBang(error);
    }
  },

  async watch(this: TransactionsHost, ...keysAndBlock: unknown[]): Promise<unknown> {
    const block = rbBlockGivenP(keysAndBlock.at(-1))
      ? (keysAndBlock.pop() as (redis: TransactionsHost) => unknown)
      : null;
    const keys = keysAndBlock as Key[];
    try {
      return await this.synchronize(async (client) => {
        const res = await client.callV(["watch", ...keys]);

        if (block) {
          try {
            return await block(this);
          } catch (error) {
            if (error instanceof ConnectionError) throw error;
            await this.unwatch();
            throw error;
          }
        } else {
          return res;
        }
      });
    } catch (error) {
      if (!(error instanceof RedisClient.Error)) throw error;
      Client.translateErrorBang(error);
    }
  },

  unwatch(this: CommandHost): Promise<string> {
    return this.sendCommand(["unwatch"]);
  },

  exec(this: CommandHost): Promise<unknown[] | null> {
    return this.sendCommand(["exec"]);
  },

  discard(this: CommandHost): Promise<string> {
    return this.sendCommand(["discard"]);
  },
};
