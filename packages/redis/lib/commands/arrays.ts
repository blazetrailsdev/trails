import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { CommandHost, Key } from "../commands.js";

export type ArgrepOptions = {
  exact?: unknown;
  match?: unknown;
  glob?: unknown;
  re?: unknown;
  logic?: string | null;
  limit?: number | null;
  withValues?: boolean | null;
  nocase?: boolean | null;
};

type ArraysHost = CommandHost & {
  argrepBound(index: unknown): unknown;
};

export const Arrays = {
  arset(this: CommandHost, key: Key, index: unknown, ...values: unknown[]): Promise<number> {
    return this.sendCommand(["arset", key, kernelInteger(index), ...values]);
  },

  arget(this: CommandHost, key: Key, index: unknown): Promise<string | null> {
    return this.sendCommand(["arget", key, kernelInteger(index)]);
  },

  armset(this: CommandHost, key: Key, ...pairs: unknown[]): Promise<number> {
    pairs =
      pairs.length === 1 && (pairs[0] instanceof Map || rbObjIsKindOf(pairs[0], Hash))
        ? pairs[0] instanceof Map
          ? [...pairs[0]].flat()
          : Object.entries(pairs[0] as object).flat()
        : pairs.flat(1);
    if (pairs.length === 0 || pairs.length % 2 === 1)
      throw new ArgumentError("wrong number of arguments");

    const args = [...eachSlice(pairs, 2)].flatMap(([index, value]) => [
      kernelInteger(index),
      value,
    ]);
    return this.sendCommand(["armset", key, ...args]);
  },

  armget(this: CommandHost, key: Key, ...indices: unknown[]): Promise<(string | null)[]> {
    indices = indices.flat(1).map((index) => kernelInteger(index));
    return this.sendCommand(["armget", key, ...indices]);
  },

  argetrange(this: CommandHost, key: Key, start: unknown, stop: unknown): Promise<unknown[]> {
    return this.sendCommand(["argetrange", key, kernelInteger(start), kernelInteger(stop)]);
  },

  arlen(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["arlen", key]);
  },

  arcount(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["arcount", key]);
  },

  ardel(this: CommandHost, key: Key, ...indices: unknown[]): Promise<number> {
    indices = indices.flat(1).map((index) => kernelInteger(index));
    return this.sendCommand(["ardel", key, ...indices]);
  },

  ardelrange(this: CommandHost, key: Key, ...ranges: unknown[]): Promise<number> {
    ranges = ranges.flat(1).map((index) => kernelInteger(index));
    if (ranges.length === 0 || ranges.length % 2 === 1)
      throw new ArgumentError("ranges must be given as start/stop pairs");

    return this.sendCommand(["ardelrange", key, ...ranges]);
  },

  arinsert(this: CommandHost, key: Key, ...values: unknown[]): Promise<number> {
    return this.sendCommand(["arinsert", key, ...values]);
  },

  arseek(this: CommandHost, key: Key, index: unknown): Promise<boolean> {
    return this.sendCommand(
      ["arseek", key, kernelInteger(index)],
      TopLevel.Redis!.Commands.Boolify,
    );
  },

  arnext(this: CommandHost, key: Key): Promise<number | null> {
    return this.sendCommand(["arnext", key]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  arlastitems(
    this: CommandHost,
    key: Key,
    count: unknown,
    { rev = false, ...rest }: { rev?: boolean } = {},
  ): Promise<unknown[]> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["arlastitems", key, kernelInteger(count)];
    if (rev) args.push("REV");
    return this.sendCommand(args);
  },

  arring(this: CommandHost, key: Key, size: unknown, ...values: unknown[]): Promise<number> {
    return this.sendCommand(["arring", key, kernelInteger(size), ...values]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  arscan(
    this: CommandHost,
    key: Key,
    start: unknown,
    stop: unknown,
    { limit = null, ...rest }: { limit?: number | null } = {},
  ): Promise<unknown[]> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["arscan", key, kernelInteger(start), kernelInteger(stop)];
    if (limit != null) args.push("LIMIT", kernelInteger(limit));
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  argrep(
    this: ArraysHost,
    key: Key,
    start: unknown,
    stop: unknown,
    {
      exact = null,
      match = null,
      glob = null,
      re = null,
      logic = null,
      limit = null,
      withValues = null,
      nocase = null,
      ...rest
    }: ArgrepOptions = {},
  ): Promise<unknown[]> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["argrep", key, this.argrepBound(start), this.argrepBound(stop)];
    for (const [predicate, values] of Object.entries({
      EXACT: exact,
      MATCH: match,
      GLOB: glob,
      RE: re,
    })) {
      for (const value of rbFArray(values)) args.push(predicate, value);
    }
    if (logic != null) {
      const operator = String(logic).toUpperCase();
      if (!["AND", "OR"].includes(operator)) throw new ArgumentError("logic must be :and or :or");

      args.push(operator);
    }
    if (limit != null) args.push("LIMIT", kernelInteger(limit));
    if (withValues) args.push("WITHVALUES");
    if (nocase) args.push("NOCASE");
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  arop(
    this: CommandHost,
    key: Key,
    start: unknown,
    stop: unknown,
    operation: string,
    { value = null, ...rest }: { value?: unknown } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    operation = String(operation).toUpperCase();
    if (operation === "MATCH" && value == null)
      throw new ArgumentError("value is required for the MATCH operation");

    const args: unknown[] = ["arop", key, kernelInteger(start), kernelInteger(stop), operation];
    if (operation === "MATCH") args.push(value);

    if (["SUM", "MIN", "MAX"].includes(operation)) {
      return this.sendCommand(args, TopLevel.Redis!.Commands.Floatify);
    } else {
      return this.sendCommand(args);
    }
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  arinfo(
    this: CommandHost,
    key: Key,
    { full = false, ...rest }: { full?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["arinfo", key];
    if (full) args.push("FULL");
    return this.sendCommand(args, TopLevel.Redis!.Commands.HashifyArrayInfo);
  },

  /** @internal */
  argrepBound(index: unknown): unknown {
    return index === "-" || index === "+" ? index : kernelInteger(index);
  },
};
