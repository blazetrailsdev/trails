import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import type { CommandHost, Key } from "../commands.js";

/** @noRailsEquivalent PERMANENT */
export type Vector = string | Uint8Array | readonly unknown[];

export const VectorSets = {
  /** @inventedArm rbGetKwargs — PERMANENT */
  vadd(
    this: CommandHost,
    key: Key,
    vector: Vector,
    element: unknown,
    {
      reduce = null,
      cas = null,
      quantization = null,
      ef = null,
      attributes = null,
      m = null,
      ...rest
    }: {
      reduce?: unknown;
      cas?: boolean | null;
      quantization?: string | null;
      ef?: unknown;
      attributes?: unknown;
      m?: unknown;
    } = {},
  ): Promise<boolean> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["vadd", key];
    if (reduce != null) args.push("REDUCE", kernelInteger(reduce));

    if (typeof vector === "string" || vector instanceof Uint8Array) {
      args.push("FP32", vector);
    } else {
      args.push("VALUES", vector.length);
      args.push(...vector.map((value) => kernelFloat(value)));
    }

    args.push(element);
    if (cas) args.push("CAS");

    if (quantization != null) {
      switch (String(quantization).toLowerCase()) {
        case "noquant":
          args.push("NOQUANT");
          break;
        case "q8":
          args.push("Q8");
          break;
        case "bin":
          args.push("BIN");
          break;
        default:
          throw new ArgumentError(`unknown quantization: ${rbInspect(quantization)}`);
      }
    }

    if (ef != null) args.push("EF", kernelInteger(ef));

    if (attributes != null) {
      args.push("SETATTR", typeof attributes === "string" ? attributes : JSON.generate(attributes));
    }

    if (m != null) args.push("M", kernelInteger(m));

    return this.sendCommand(args, TopLevel.Redis!.Commands.BoolifyBoolean);
  },

  vcard(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["vcard", key]);
  },

  vdim(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["vdim", key]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  vemb(
    this: CommandHost,
    key: Key,
    element: unknown,
    { raw = null, ...rest }: { raw?: boolean | null } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if (raw) {
      return this.sendCommand(
        ["vemb", key, element, "RAW"],
        TopLevel.Redis!.Commands.HashifyVectorEmbeddingRaw,
      );
    } else {
      return this.sendCommand(["vemb", key, element], TopLevel.Redis!.Commands.FloatifyArray);
    }
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  vlinks(
    this: CommandHost,
    key: Key,
    element: unknown,
    {
      withscores = false,
      withScores = withscores,
      ...rest
    }: { withscores?: boolean; withScores?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if (withScores) {
      return this.sendCommand(
        ["vlinks", key, element, "WITHSCORES"],
        TopLevel.Redis!.Commands.HashifyVectorLinksWithScores,
      );
    } else {
      return this.sendCommand(["vlinks", key, element]);
    }
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  vsim(
    this: CommandHost,
    key: Key,
    {
      vector = null,
      element = null,
      withscores = false,
      withScores = withscores,
      withattribs = false,
      withAttribs = withattribs,
      raw = false,
      count = null,
      epsilon = null,
      ef = null,
      filter = null,
      filterEf = null,
      truth = null,
      nothread = null,
      ...rest
    }: {
      vector?: Vector | null;
      element?: unknown;
      withscores?: boolean;
      withScores?: boolean;
      withattribs?: boolean;
      withAttribs?: boolean;
      raw?: boolean;
      count?: unknown;
      epsilon?: unknown;
      ef?: unknown;
      filter?: string | null;
      filterEf?: unknown;
      truth?: boolean | null;
      nothread?: boolean | null;
    } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    if ((vector == null) === (element == null)) {
      throw new ArgumentError("must provide exactly one of vector or element");
    }

    const args: unknown[] = ["vsim", key];
    if (element != null) {
      args.push("ELE", element);
    } else if (typeof vector === "string" || vector instanceof Uint8Array) {
      args.push("FP32", vector);
    } else {
      args.push("VALUES", vector!.length);
      args.push(...vector!.map((value) => kernelFloat(value)));
    }
    if (withScores) args.push("WITHSCORES");
    if (withAttribs) args.push("WITHATTRIBS");
    if (count != null) args.push("COUNT", kernelInteger(count));
    if (epsilon != null) args.push("EPSILON", kernelFloat(epsilon));
    if (ef != null) args.push("EF", kernelInteger(ef));
    if (filter != null) args.push("FILTER", filter);
    if (filterEf != null) args.push("FILTER-EF", kernelInteger(filterEf));
    if (truth) args.push("TRUTH");
    if (nothread) args.push("NOTHREAD");

    if (withScores && withAttribs) {
      return this.sendCommand(args, (reply) => {
        reply = TopLevel.Redis!.Commands.HashifyVectorScoresWithAttribs(reply);
        if (raw || !rbObjIsKindOf(reply, Hash)) {
          return reply;
        } else {
          return Object.fromEntries(
            Object.entries(reply as Record<string, [unknown, string | null]>).map(
              ([name, [score, attribs]]) => [
                name,
                [score, attribs == null ? null : JSON.parse(attribs)],
              ],
            ),
          );
        }
      });
    } else if (withScores) {
      return this.sendCommand(args, TopLevel.Redis!.Commands.HashifyVectorScores);
    } else if (withAttribs) {
      return this.sendCommand(args, (reply) => {
        reply = TopLevel.Redis!.Commands.Hashify(reply);
        if (raw || !rbObjIsKindOf(reply, Hash)) {
          return reply;
        } else {
          return Object.fromEntries(
            Object.entries(reply as Record<string, string | null>).map(([name, attribs]) => [
              name,
              attribs == null ? null : JSON.parse(attribs),
            ]),
          );
        }
      });
    } else {
      return this.sendCommand(args);
    }
  },

  vrem(this: CommandHost, key: Key, element: unknown): Promise<boolean> {
    return this.sendCommand(["vrem", key, element], TopLevel.Redis!.Commands.BoolifyBoolean);
  },

  vismember(this: CommandHost, key: Key, element: unknown): Promise<boolean> {
    return this.sendCommand(["vismember", key, element], TopLevel.Redis!.Commands.BoolifyBoolean);
  },

  vrandmember(this: CommandHost, key: Key, count: unknown = null): Promise<unknown> {
    if (count == null) {
      return this.sendCommand(["vrandmember", key]);
    } else {
      return this.sendCommand(["vrandmember", key, kernelInteger(count)]);
    }
  },

  vrange(
    this: CommandHost,
    key: Key,
    start: unknown,
    stop: unknown,
    count: unknown = null,
  ): Promise<string[]> {
    const args: unknown[] = ["vrange", key, start, stop];
    if (count != null) args.push(kernelInteger(count));
    return this.sendCommand(args);
  },

  vinfo(this: CommandHost, key: Key): Promise<Record<string, unknown> | null> {
    return this.sendCommand(["vinfo", key], TopLevel.Redis!.Commands.Hashify);
  },

  vsetattr(this: CommandHost, key: Key, element: unknown, attributes: unknown): Promise<boolean> {
    let json: string;
    if (attributes == null) json = "";
    else if (typeof attributes === "string") json = attributes;
    else json = JSON.generate(attributes);
    return this.sendCommand(
      ["vsetattr", key, element, json],
      TopLevel.Redis!.Commands.BoolifyBoolean,
    );
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  vgetattr(
    this: CommandHost,
    key: Key,
    element: unknown,
    { raw = false, ...rest }: { raw?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    return this.sendCommand(["vgetattr", key, element], (reply) => {
      if (reply == null || raw) {
        return reply;
      } else {
        return JSON.parse(reply as string);
      }
    });
  },
};
