import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { CommandHost, Key } from "../commands.js";

export const Bitmaps = {
  setbit(this: CommandHost, key: Key, offset: number, value: number): Promise<number> {
    return this.sendCommand(["setbit", key, offset, value]);
  },

  getbit(this: CommandHost, key: Key, offset: number): Promise<number> {
    return this.sendCommand(["getbit", key, offset]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  bitcount(
    this: CommandHost,
    key: Key,
    start: number = 0,
    stop: number = -1,
    { scale = null, ...rest }: { scale?: string | null } = {},
  ): Promise<number> {
    rbGetKwargs(rest, []);
    const command: unknown[] = ["bitcount", key, start, stop];
    if (scale != null) command.push(scale);
    return this.sendCommand(command);
  },

  bitop(this: CommandHost, operation: string, destkey: Key, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    const command: unknown[] = ["bitop", operation, destkey];
    command.push(...keys);
    return this.sendCommand(command);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  bitpos(
    this: CommandHost,
    key: Key,
    bit: number,
    start: number | null = null,
    stop: number | null = null,
    { scale = null, ...rest }: { scale?: string | null } = {},
  ): Promise<number> {
    rbGetKwargs(rest, []);
    if (stop != null && start == null)
      throw new ArgumentError("stop parameter specified without start parameter");

    const command: unknown[] = ["bitpos", key, bit];
    if (start != null) command.push(start);
    if (stop != null) command.push(stop);
    if (scale != null) command.push(scale);
    return this.sendCommand(command);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  bitrangeintarray(
    this: CommandHost,
    key: Key,
    start: number,
    stop: number,
    {
      scale = null,
      limit = null,
      zeros = false,
      ...rest
    }: { scale?: string | null; limit?: number | null; zeros?: boolean } = {},
  ): Promise<number[]> {
    rbGetKwargs(rest, []);
    const command: unknown[] = ["bitrangeintarray", key, start, stop];
    if (scale != null) command.push(scale);
    if (limit != null) command.push("LIMIT", limit);
    if (zeros) command.push("ZEROS");
    return this.sendCommand(command);
  },
};
