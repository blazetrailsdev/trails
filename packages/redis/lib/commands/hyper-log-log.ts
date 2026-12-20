import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { CommandHost, Key } from "../commands.js";

export const HyperLogLog = {
  pfadd(this: CommandHost, key: Key, member: unknown): Promise<boolean> {
    return this.sendCommand(["pfadd", key, member], TopLevel.Redis!.Commands.Boolify);
  },

  pfcount(this: CommandHost, ...keys: unknown[]): Promise<number> {
    return this.sendCommand(["pfcount", ...keys.flat(1)]);
  },

  pfmerge(this: CommandHost, destKey: Key, ...sourceKey: unknown[]): Promise<boolean> {
    return this.sendCommand(
      ["pfmerge", destKey, ...sourceKey],
      TopLevel.Redis!.Commands.BoolifySet,
    );
  },
};
