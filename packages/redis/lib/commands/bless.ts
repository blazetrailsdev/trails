import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { CommandHost, Key } from "../commands.js";

export type BlessScanOptions = { count?: number | null };

type BlessHost = CommandHost & {
  blessScan(cursor: unknown, flag: string, options?: BlessScanOptions): Promise<[string, string[]]>;
};

export const Bless = {
  blessGet(this: CommandHost, key: Key): Promise<string[]> {
    return this.sendCommand(["bless", "GET", key]);
  },

  blessSet(this: CommandHost, key: Key, flag: string): Promise<boolean> {
    return this.sendCommand(["bless", "SET", key, flag], TopLevel.Redis!.Commands.Boolify);
  },

  blessClear(this: CommandHost, key: Key, flag: string): Promise<boolean> {
    return this.sendCommand(["bless", "CLEAR", key, flag], TopLevel.Redis!.Commands.Boolify);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  blessScan(
    this: CommandHost,
    cursor: unknown,
    flag: string,
    { count = null, ...rest }: BlessScanOptions = {},
  ): Promise<[string, string[]]> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["bless", "SCAN", cursor, flag];
    if (count != null) args.push("COUNT", kernelInteger(count));

    return this.sendCommand(args);
  },

  blessScanEach(
    this: BlessHost,
    flag: string,
    options: BlessScanOptions = {},
    block: ((key: string) => unknown) | null = null,
  ): Promise<void> | Enumerator {
    if (!block) return toEnum(this, "blessScanEach", flag, options);

    return (async () => {
      let cursor: unknown = 0;
      for (;;) {
        let keys: string[];
        [cursor, keys] = await this.blessScan(cursor, flag, options);
        for (const key of keys) await block(key);
        if (cursor === "0") break;
      }
    })();
  },
};
