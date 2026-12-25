import type { RedisClient } from "@blazetrails/redis-client";
import type { CommandHost } from "../commands.js";
import { ConnectionError } from "../errors.js";

type ConnectionHost = CommandHost & {
  synchronize<T>(block: (client: RedisClient) => T | Promise<T>): Promise<T>;
};

export const Connection = {
  auth(this: CommandHost, ...args: unknown[]): Promise<string> {
    return this.sendCommand(["auth", ...args]);
  },

  ping(this: CommandHost, message: unknown = null): Promise<string> {
    return this.sendCommand(["ping", message].filter((part) => part != null));
  },

  echo(this: CommandHost, value: unknown): Promise<string> {
    return this.sendCommand(["echo", value]);
  },

  select(this: CommandHost, db: number): Promise<string> {
    return this.sendCommand(["select", db]);
  },

  quit(this: ConnectionHost): Promise<unknown> {
    return this.synchronize(async (client) => {
      try {
        return await client.callV(["quit"]);
      } catch (error) {
        if (!(error instanceof ConnectionError)) throw error;
        return null;
      } finally {
        client.close();
      }
    });
  },
};
