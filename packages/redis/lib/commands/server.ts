import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import type { RedisClient } from "@blazetrails/redis-client";
import type { CommandHost } from "../commands.js";
import { ConnectionError } from "../errors.js";
import { rbObjAsString, TopLevel } from "@blazetrails/ruby-compat/object";

type ServerHost = CommandHost & {
  synchronize<T>(block: (client: RedisClient) => T | Promise<T>): Promise<T>;
};

export const Server = {
  bgrewriteaof(this: CommandHost): Promise<string> {
    return this.sendCommand(["bgrewriteaof"]);
  },

  bgsave(this: CommandHost): Promise<string> {
    return this.sendCommand(["bgsave"]);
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

  monitor(this: ServerHost, block?: (event: unknown) => unknown): Promise<never> {
    return this.synchronize(async (redisClient) => {
      const client = await redisClient.pubsub();
      await client.callV(["monitor"]);
      for (;;) {
        if (typeof block !== "function") throw new LocalJumpError("no block given (yield)");
        await block(await client.nextEvent());
      }
    });
  },

  save(this: CommandHost): Promise<string> {
    return this.sendCommand(["save"]);
  },

  waitaof(
    this: CommandHost,
    numlocal: unknown,
    numreplicas: unknown,
    timeout: unknown,
  ): Promise<[number, number]> {
    timeout = kernelInteger(timeout);
    const command = ["waitaof", kernelInteger(numlocal), kernelInteger(numreplicas), timeout];
    return this.sendBlockingCommand(command, Number(timeout) / 1000.0);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  hotkeysStart(
    this: CommandHost,
    {
      metrics,
      count = null,
      duration = null,
      sample = null,
      slots = null,
      ...rest
    }: {
      metrics: unknown;
      count?: unknown;
      duration?: unknown;
      sample?: unknown;
      slots?: unknown;
    } = {} as {
      metrics: unknown;
    },
  ): Promise<string> {
    rbGetKwargs({ metrics, ...rest }, ["metrics"], 1);
    metrics = rbFArray(metrics).map((metric) => rbObjAsString(metric).toUpperCase());
    if ((metrics as string[]).length === 0) throw new ArgumentError("metrics must not be empty");

    const args: unknown[] = ["hotkeys", "START", "METRICS", (metrics as string[]).length].concat(
      metrics as string[],
    );
    if (count != null) args.push("COUNT", kernelInteger(count));
    if (duration != null) args.push("DURATION", kernelInteger(duration));
    if (sample != null) args.push("SAMPLE", kernelInteger(sample));
    slots = rbFArray(slots);
    if ((slots as unknown[]).length !== 0) {
      args.push(
        "SLOTS",
        (slots as unknown[]).length,
        ...(slots as unknown[]).map((slot) => kernelInteger(slot)),
      );
    }
    return this.sendCommand(args);
  },

  hotkeysGet(this: CommandHost): Promise<Record<string, unknown> | null> {
    return this.sendCommand(["hotkeys", "GET"], TopLevel.Redis!.Commands.HashifyHotkeys);
  },

  hotkeysStop(this: CommandHost): Promise<string | null> {
    return this.sendCommand(["hotkeys", "STOP"]);
  },

  hotkeysReset(this: CommandHost): Promise<string> {
    return this.sendCommand(["hotkeys", "RESET"]);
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

  slowlog(this: CommandHost, subcommand: string, length: unknown = null): Promise<unknown> {
    const args: unknown[] = ["slowlog", subcommand];
    if (length != null) args.push(kernelInteger(length));
    return this.sendCommand(args);
  },

  sync(this: CommandHost): Promise<unknown> {
    return this.sendCommand(["sync"]);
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
