import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbObjAsString, TopLevel } from "@blazetrails/ruby-compat/object";
import type { CommandHost, Key } from "../../commands.js";

const JSON_SET_FPHA_TYPES = Object.freeze(["BF16", "FP16", "FP32", "FP64"]);

export const NumincrbyNormalize = (reply: unknown, jsonpath: boolean): unknown => {
  if (reply == null) return null;

  if (typeof reply === "string") reply = JSON.parse(reply);
  if (jsonpath) {
    return rbFArray(reply);
  } else if (Array.isArray(reply)) {
    return reply.filter((value) => value != null).at(-1) ?? null;
  } else {
    return reply;
  }
};

export const TypeNormalize = (reply: unknown, jsonpath: boolean): unknown => {
  if (reply == null) return null;

  if (jsonpath) {
    return (reply as unknown[]).flat(Infinity);
  } else if (Array.isArray(reply)) {
    return reply[0] ?? null;
  } else {
    return reply;
  }
};

type JsonHost = CommandHost & {
  isJsonPath(path: unknown): boolean;
};

export const Json = {
  NumincrbyNormalize,
  TypeNormalize,

  /** @inventedArm rbGetKwargs — PERMANENT */
  jsonSet(
    this: CommandHost,
    key: Key,
    path: string,
    value: unknown,
    {
      nx = false,
      xx = false,
      raw = false,
      fpha = null,
      ...rest
    }: { nx?: boolean; xx?: boolean; raw?: boolean; fpha?: string | null } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if (nx && xx) throw new ArgumentError("nx and xx are mutually exclusive");

    if (fpha != null) {
      fpha = String(fpha).toUpperCase();
      if (!JSON_SET_FPHA_TYPES.includes(fpha)) {
        throw new ArgumentError(`fpha accepts only: ${JSON_SET_FPHA_TYPES.join(", ")}`);
      }
    }

    if (!raw) value = JSON.generate(value);
    const args: unknown[] = ["JSON.SET", key, path, value];
    if (nx) args.push("NX");
    if (xx) args.push("XX");
    if (fpha != null) args.push("FPHA", fpha);

    if (nx || xx) {
      return this.sendCommand(args, TopLevel.Redis!.Commands.BoolifySet);
    } else {
      return this.sendCommand(args);
    }
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  jsonGet(this: CommandHost, key: Key, ...paths: unknown[]): Promise<unknown> {
    const { raw = false, ...rest } = (rbObjIsKindOf(paths.at(-1), Hash) ? paths.pop() : {}) as {
      raw?: boolean;
    };
    rbGetKwargs(rest, []);
    return this.sendCommand(["JSON.GET", key, ...paths], (reply) => {
      if (reply == null || raw) {
        return reply;
      } else {
        return JSON.parse(reply as string);
      }
    });
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  jsonMset(this: CommandHost, ...args: unknown[]): Promise<string> {
    const { raw = false, ...rest } = (
      args.length % 3 === 1 && rbObjIsKindOf(args.at(-1), Hash) ? args.pop() : {}
    ) as { raw?: boolean };
    rbGetKwargs(rest, []);
    if (args.length === 0 || args.length % 3 !== 0) {
      throw new ArgumentError("wrong number of arguments (expected key/path/value triplets)");
    }

    const command: unknown[] = ["JSON.MSET"];
    for (const [key, path, value] of eachSlice(args, 3)) {
      command.push(key, path, raw ? value : JSON.generate(value));
    }
    return this.sendCommand(command);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  jsonMget(this: CommandHost, ...keys: unknown[]): Promise<unknown[]> {
    const { raw = false, ...rest } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as {
      raw?: boolean;
    };
    rbGetKwargs(rest, []);
    const path = keys.pop();
    keys = keys.flat(1);
    return this.sendCommand(["JSON.MGET", ...keys, path], (reply) => {
      if (reply == null) {
        return reply;
      } else {
        return (reply as (string | null)[]).map((value) =>
          value == null || raw ? value : JSON.parse(value),
        );
      }
    });
  },

  jsonDel(this: CommandHost, key: Key, path: string | null = null): Promise<number> {
    const args: unknown[] = ["JSON.DEL", key];
    if (path != null) args.push(path);
    return this.sendCommand(args);
  },

  jsonForget(this: CommandHost, key: Key, path: string | null = null): Promise<number> {
    const args: unknown[] = ["JSON.FORGET", key];
    if (path != null) args.push(path);
    return this.sendCommand(args);
  },

  jsonClear(this: CommandHost, key: Key, path: string | null = null): Promise<number> {
    const args: unknown[] = ["JSON.CLEAR", key];
    if (path != null) args.push(path);
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  jsonMerge(
    this: CommandHost,
    key: Key,
    path: string,
    value: unknown,
    { raw = false, ...rest }: { raw?: boolean } = {},
  ): Promise<string> {
    rbGetKwargs(rest, []);
    if (!raw) value = JSON.generate(value);
    return this.sendCommand(["JSON.MERGE", key, path, value]);
  },

  jsonArrappend(this: CommandHost, key: Key, path: string, ...values: unknown[]): Promise<unknown> {
    const last = values.at(-1);
    const { raw = false } = (
      rbObjIsKindOf(last, Hash) &&
      Object.keys(last as object).length === 1 &&
      "raw" in (last as object) &&
      [undefined, null, true, false].includes((last as { raw?: boolean | null }).raw)
        ? values.pop()
        : {}
    ) as { raw?: boolean };
    if (!raw) values = values.map((value) => JSON.generate(value));
    return this.sendCommand(["JSON.ARRAPPEND", key, path, ...values]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  jsonArrindex(
    this: CommandHost,
    key: Key,
    path: string,
    value: unknown,
    {
      start = null,
      stop = null,
      raw = false,
      ...rest
    }: { start?: unknown; stop?: unknown; raw?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if (!raw) value = JSON.generate(value);
    const args: unknown[] = ["JSON.ARRINDEX", key, path, value];
    if (!(start == null && stop == null)) {
      args.push(kernelInteger(start ?? 0));
      if (stop != null) args.push(kernelInteger(stop));
    }
    return this.sendCommand(args);
  },

  jsonArrinsert(
    this: CommandHost,
    key: Key,
    path: string,
    index: unknown,
    ...values: unknown[]
  ): Promise<unknown> {
    const last = values.at(-1);
    const { raw = false } = (
      rbObjIsKindOf(last, Hash) &&
      Object.keys(last as object).length === 1 &&
      "raw" in (last as object) &&
      [undefined, null, true, false].includes((last as { raw?: boolean | null }).raw)
        ? values.pop()
        : {}
    ) as { raw?: boolean };
    if (!raw) values = values.map((value) => JSON.generate(value));
    return this.sendCommand(["JSON.ARRINSERT", key, path, kernelInteger(index), ...values]);
  },

  jsonArrlen(this: CommandHost, key: Key, path: string | null = null): Promise<unknown> {
    const args: unknown[] = ["JSON.ARRLEN", key];
    if (path != null) args.push(path);
    return this.sendCommand(args);
  },

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  jsonArrpop(
    this: CommandHost,
    key: Key,
    path: string | { raw?: boolean } | null = null,
    index: unknown = null,
    options: { raw?: boolean } = {},
  ): Promise<unknown> {
    if (rbObjIsKindOf(path, Hash)) {
      options = path as { raw?: boolean };
      path = null;
    } else if (rbObjIsKindOf(index, Hash)) {
      options = index as { raw?: boolean };
      index = null;
    }
    const { raw = false, ...rest } = options;
    rbGetKwargs(rest, []);
    if (index != null && path == null) throw new ArgumentError("index requires a path");

    const args: unknown[] = ["JSON.ARRPOP", key];
    if (path != null) {
      args.push(path);
      if (index != null) args.push(kernelInteger(index));
    }

    return this.sendCommand(args, (reply) => {
      if (reply == null || raw) {
        return reply;
      } else if (Array.isArray(reply)) {
        return reply.map((value) => (value == null ? null : JSON.parse(value as string)));
      } else {
        return JSON.parse(reply as string);
      }
    });
  },

  jsonArrtrim(
    this: CommandHost,
    key: Key,
    path: string,
    start: unknown,
    stop: unknown,
  ): Promise<unknown> {
    return this.sendCommand(["JSON.ARRTRIM", key, path, kernelInteger(start), kernelInteger(stop)]);
  },

  jsonNumincrby(this: JsonHost, key: Key, path: string, number: unknown): Promise<unknown> {
    const jsonpath = this.isJsonPath(path);
    return this.sendCommand(["JSON.NUMINCRBY", key, path, number], (reply) =>
      NumincrbyNormalize(reply, jsonpath),
    );
  },

  jsonType(this: JsonHost, key: Key, path: string | null = null): Promise<unknown> {
    const jsonpath = this.isJsonPath(path);
    const args: unknown[] = ["JSON.TYPE", key];
    if (path != null) args.push(path);
    return this.sendCommand(args, (reply) => TypeNormalize(reply, jsonpath));
  },

  jsonObjkeys(this: CommandHost, key: Key, path: string | null = null): Promise<unknown> {
    const args: unknown[] = ["JSON.OBJKEYS", key];
    if (path != null) args.push(path);
    return this.sendCommand(args);
  },

  jsonObjlen(this: CommandHost, key: Key, path: string | null = null): Promise<unknown> {
    const args: unknown[] = ["JSON.OBJLEN", key];
    if (path != null) args.push(path);
    return this.sendCommand(args);
  },

  jsonStrlen(this: CommandHost, key: Key, path: string | null = null): Promise<unknown> {
    const args: unknown[] = ["JSON.STRLEN", key];
    if (path != null) args.push(path);
    return this.sendCommand(args);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  jsonStrappend(
    this: CommandHost,
    key: Key,
    path: string,
    value: unknown,
    { raw = false, ...rest }: { raw?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if (!raw) value = JSON.generate(value);
    return this.sendCommand(["JSON.STRAPPEND", key, path, value]);
  },

  jsonToggle(this: CommandHost, key: Key, path: string): Promise<unknown> {
    return this.sendCommand(["JSON.TOGGLE", key, path]);
  },

  jsonDebugMemory(this: CommandHost, key: Key, path: string | null = null): Promise<unknown> {
    const args: unknown[] = ["JSON.DEBUG", "MEMORY", key];
    if (path != null) args.push(path);
    return this.sendCommand(args);
  },

  /** @internal */
  isJsonPath(path: unknown): boolean {
    return rbObjAsString(path).startsWith("$");
  },
};
