import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import type { CommandHost } from "../commands.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";

type FunctionOptions = {
  replace?: boolean;
  libraryname?: string;
  withcode?: boolean;
  policy?: string;
};
type EvalOptions = { keys?: unknown[]; argv?: unknown[] };

export const Scripting = {
  script(this: CommandHost, subcommand: string, ...args: unknown[]): Promise<unknown> {
    subcommand = String(subcommand).toLowerCase();

    if (subcommand === "exists") {
      const arg = args[0];

      return this.sendCommand(["script", "exists", arg], (reply) => {
        reply = (reply as unknown[]).map((r) => TopLevel.Redis!.Commands.Boolify(r));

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

  function(this: CommandHost, subcommand: string, ...args: unknown[]): Promise<unknown> {
    let options: FunctionOptions = {};
    if (rbObjIsKindOf(args.at(-1), Hash)) options = args.pop() as FunctionOptions;
    subcommand = String(subcommand).toLowerCase();

    switch (subcommand) {
      case "load": {
        const command: unknown[] = ["function", "load"];
        if (options.replace) command.push("REPLACE");
        return this.sendCommand([...command, ...args]);
      }
      case "list": {
        const command: unknown[] = ["function", "list", ...args];
        if (options.libraryname) command.push("LIBRARYNAME", options.libraryname);
        if (options.withcode) command.push("WITHCODE");
        return this.sendCommand(command, TopLevel.Redis!.Commands.HashifyFunctionList);
      }
      case "restore": {
        const command: unknown[] = ["function", "restore", ...args];
        if (options.policy) command.push(String(options.policy).toUpperCase());
        return this.sendCommand(command);
      }
      case "stats":
        return this.sendCommand(
          ["function", "stats"],
          TopLevel.Redis!.Commands.HashifyFunctionStats,
        );
      default:
        return this.sendCommand(["function", subcommand, ...args]);
    }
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
    if (rbObjIsKindOf(last, Hash)) {
      options = args.pop() as EvalOptions;
    }
    options ??= {};

    const keys = (args.shift() ?? options.keys ?? []) as unknown[];
    const argv = (args.shift() ?? options.argv ?? []) as unknown[];

    return this.sendCommand([cmd, script, keys.length, ...keys, ...argv]);
  },
};
