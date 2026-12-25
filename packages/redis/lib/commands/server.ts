import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { RedisClient } from "@blazetrails/redis-client";
import type { CommandHost } from "../commands.js";
import { ConnectionError } from "../errors.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";

type ServerHost = CommandHost & {
  synchronize<T>(block: (client: RedisClient) => T | Promise<T>): Promise<T>;
};

export const Server = {
  bgrewriteaof(this: CommandHost): Promise<string> {
    return this.sendCommand(["bgrewriteaof"]);
  },

  config(this: CommandHost, action: string, ...args: unknown[]): Promise<unknown> {
    return this.sendCommand(["config", action, ...args], (reply) => {
      if (Array.isArray(reply) && action === "get") {
        return TopLevel.Redis!.Commands.Hashify(reply);
      } else {
        return reply;
      }
    });
  },

  client(this: CommandHost, subcommand: string, ...args: unknown[]): Promise<unknown> {
    return this.sendCommand(["client", subcommand, ...args], (reply) => {
      if (String(subcommand) === "list") {
        return String(reply)
          .split(/(?<=\n)/)
          .map((line) => {
            const entries = line.replace(/\r?\n$/, "").split(/[ =]/);
            return Object.fromEntries(eachSlice(entries, 2));
          });
      } else {
        return reply;
      }
    });
  },

  dbsize(this: CommandHost): Promise<number> {
    return this.sendCommand(["dbsize"]);
  },

  flushall(this: CommandHost, options: { async?: boolean } | null = null): Promise<string> {
    if (options && options.async) {
      return this.sendCommand(["flushall", "async"]);
    } else {
      return this.sendCommand(["flushall"]);
    }
  },

  flushdb(this: CommandHost, options: { async?: boolean } | null = null): Promise<string> {
    if (options && options.async) {
      return this.sendCommand(["flushdb", "async"]);
    } else {
      return this.sendCommand(["flushdb"]);
    }
  },

  info(this: CommandHost, ...sections: unknown[]): Promise<Record<string, unknown>> {
    sections = sections.flat(1).filter((section) => section != null);
    return this.sendCommand(["info", ...sections], (reply) => {
      if (typeof reply === "string") {
        let hash: Record<string, unknown> = TopLevel.Redis!.Commands.HashifyInfo(reply);

        if (sections.length === 1 && String(sections[0]) === "commandstats") {
          hash = Object.fromEntries(
            Object.entries(hash).map(([k, v]) => {
              const stats = Object.fromEntries(
                String(v)
                  .split(",")
                  .map((e) => e.split("=")),
              );
              return [/^cmdstat_(.*)$/.exec(k)?.[1] ?? null, stats];
            }),
          );
        }
        return hash;
      }

      return reply;
    });
  },

  lastsave(this: CommandHost): Promise<number> {
    return this.sendCommand(["lastsave"]);
  },

  save(this: CommandHost): Promise<string> {
    return this.sendCommand(["save"]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  shutdown(
    this: ServerHost,
    {
      save = null,
      now = false,
      force = false,
      abort = false,
      ...rest
    }: { save?: boolean | null; now?: boolean; force?: boolean; abort?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["shutdown"];
    if (save != null) args.push(save ? "SAVE" : "NOSAVE");
    if (now) args.push("NOW");
    if (force) args.push("FORCE");
    if (abort) args.push("ABORT");

    return this.synchronize((client) =>
      client.disableReconnection(async () => {
        try {
          return await client.callV(args);
        } catch (error) {
          if (!(error instanceof ConnectionError)) throw error;
          return null;
        }
      }),
    );
  },

  slaveof(this: CommandHost, host: unknown, port: unknown): Promise<string> {
    return this.sendCommand(["slaveof", host, port]);
  },

  time(this: CommandHost): Promise<[number, number]> {
    return this.sendCommand(
      ["time"],
      (reply) => (reply as unknown[] | null)?.map((part) => Math.trunc(Number(part))) ?? null,
    );
  },

  debug(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return this.sendCommand(["debug", ...args]);
  },
};
