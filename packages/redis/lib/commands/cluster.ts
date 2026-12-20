import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { CommandHost } from "../commands.js";

export const Cluster = {
  cluster(this: CommandHost, subcommand: string, ...args: unknown[]): Promise<unknown> {
    const block =
      String(subcommand).toLowerCase() === "slot-stats"
        ? TopLevel.Redis!.Commands.HashifyClusterSlotStats
        : TopLevel.Redis!.Commands.Noop;
    return this.sendCommand(["cluster", subcommand, ...args], block);
  },

  asking(this: CommandHost): Promise<string> {
    return this.sendCommand(["asking"]);
  },
};
