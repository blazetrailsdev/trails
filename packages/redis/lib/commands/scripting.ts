import { Boolify, type CommandHost } from "../commands.js";

type EvalOptions = { keys?: unknown[]; argv?: unknown[] };

export const Scripting = {
  script(this: CommandHost, subcommand: string, ...args: unknown[]): Promise<unknown> {
    subcommand = String(subcommand).toLowerCase();

    if (subcommand === "exists") {
      const arg = args[0];

      return this.sendCommand(["script", "exists", arg], (reply) => {
        reply = (reply as unknown[]).map((r) => Boolify(r));

        if (Array.isArray(arg)) {
          return reply;
        } else {
          return (reply as unknown[])[0];
        }
      });
    } else {
      return this.sendCommand(["script", subcommand, ...args]);
    }
  },

  eval(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return Scripting._eval.call(this, "eval", args);
  },

  evalsha(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return Scripting._eval.call(this, "evalsha", args);
  },

  fcall(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return Scripting._eval.call(this, "fcall", args);
  },

  fcallRo(this: CommandHost, ...args: unknown[]): Promise<unknown> {
    return Scripting._eval.call(this, "fcall_ro", args);
  },

  /** @internal */
  _eval(this: CommandHost, cmd: string, args: unknown[]): Promise<unknown> {
    const script = args.shift();
    const last = args.at(-1);
    let options: EvalOptions | undefined;
    if (last !== null && typeof last === "object" && !Array.isArray(last)) {
      options = args.pop() as EvalOptions;
    }
    options ??= {};

    const keys = (args.shift() ?? options.keys ?? []) as unknown[];
    const argv = (args.shift() ?? options.argv ?? []) as unknown[];

    return this.sendCommand([cmd, script, keys.length, ...keys, ...argv]);
  },
};
