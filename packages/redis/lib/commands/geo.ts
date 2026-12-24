import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { CommandHost, Key } from "../commands.js";

export type GeoArgumentsOptions = {
  options?: unknown;
  sort?: string | null;
  count?: number | null;
  countAny?: boolean;
};

export type GeoSearchOptions = {
  frommember?: unknown;
  fromlonlat?: unknown[] | null;
  byradius?: unknown[] | null;
  bybox?: unknown[] | null;
  sort?: string | null;
  count?: number | null;
  countAny?: boolean;
};

type GeoHost = CommandHost & {
  _geoarguments(...args: unknown[]): unknown[];
};

export const Geo = {
  /** @inventedArm rbGetKwargs — PERMANENT */
  geoadd(this: CommandHost, key: Key, ...member: unknown[]): Promise<number> {
    const {
      nx = false,
      xx = false,
      ch = false,
      ...rest
    } = (rbObjIsKindOf(member.at(-1), Hash) ? member.pop() : {}) as {
      nx?: boolean;
      xx?: boolean;
      ch?: boolean;
    };
    rbGetKwargs(rest, []);
    if (nx && xx) throw new ArgumentError("can't supply both nx and xx");

    const args: unknown[] = ["geoadd", key];
    if (nx) args.push("NX");
    if (xx) args.push("XX");
    if (ch) args.push("CH");
    args.push(...member);
    return this.sendCommand(args);
  },

  geohash(this: CommandHost, key: Key, member: unknown): Promise<(string | null)[]> {
    return this.sendCommand(["geohash", key, member]);
  },

  georadius(this: GeoHost, ...args: unknown[]): Promise<unknown> {
    const geoarguments = this._geoarguments(...args);

    return this.sendCommand(["georadius", ...geoarguments]);
  },

  georadiusbymember(this: GeoHost, ...args: unknown[]): Promise<unknown> {
    const geoarguments = this._geoarguments(...args);

    return this.sendCommand(["georadiusbymember", ...geoarguments]);
  },

  geopos(this: CommandHost, key: Key, member: unknown): Promise<unknown[]> {
    return this.sendCommand(["geopos", key, member]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  geosearch(
    this: GeoHost,
    key: Key,
    {
      frommember = null,
      fromlonlat = null,
      byradius = null,
      bybox = null,
      sort = null,
      count = null,
      countAny = false,
      withcoord = false,
      withdist = false,
      withhash = false,
      ...rest
    }: GeoSearchOptions & { withcoord?: boolean; withdist?: boolean; withhash?: boolean } = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    const args: unknown[] = [key];
    if (frommember != null) args.push("FROMMEMBER", frommember);
    if (fromlonlat != null) args.push("FROMLONLAT", fromlonlat[0], fromlonlat[1]);
    if (byradius != null) args.push("BYRADIUS", byradius[0], byradius[1]);
    if (bybox != null) args.push("BYBOX", bybox[0], bybox[1], bybox[2]);

    const options: string[] = [];
    if (withcoord) options.push("WITHCOORD");
    if (withdist) options.push("WITHDIST");
    if (withhash) options.push("WITHHASH");

    const geoarguments = this._geoarguments(...args, { sort, count, countAny, options });

    return this.sendCommand(["geosearch", ...geoarguments]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  geosearchstore(
    this: GeoHost,
    destination: Key,
    source: Key,
    {
      frommember = null,
      fromlonlat = null,
      byradius = null,
      bybox = null,
      sort = null,
      count = null,
      countAny = false,
      storedist = false,
      ...rest
    }: GeoSearchOptions & { storedist?: boolean } = {},
  ): Promise<number> {
    rbGetKwargs(rest, []);
    const args: unknown[] = [destination, source];
    if (frommember != null) args.push("FROMMEMBER", frommember);
    if (fromlonlat != null) args.push("FROMLONLAT", fromlonlat[0], fromlonlat[1]);
    if (byradius != null) args.push("BYRADIUS", byradius[0], byradius[1]);
    if (bybox != null) args.push("BYBOX", bybox[0], bybox[1], bybox[2]);

    const options: string[] = [];
    if (storedist) options.push("STOREDIST");

    const geoarguments = this._geoarguments(...args, { sort, count, countAny, options });

    return this.sendCommand(["geosearchstore", ...geoarguments]);
  },

  geodist(
    this: CommandHost,
    key: Key,
    member1: unknown,
    member2: unknown,
    unit: string = "m",
  ): Promise<string | null> {
    return this.sendCommand(["geodist", key, member1, member2, unit]);
  },

  /**
   * @internal
   * @inventedArm rbGetKwargs — PERMANENT
   */
  _geoarguments(...args: unknown[]): unknown[] {
    const {
      options = null,
      sort = null,
      count = null,
      countAny = false,
      ...rest
    } = (rbObjIsKindOf(args.at(-1), Hash) ? args.pop() : {}) as GeoArgumentsOptions;
    rbGetKwargs(rest, []);
    if (sort != null) args.push(sort);
    if (count != null) {
      args.push("COUNT", kernelInteger(count));
      if (countAny) args.push("ANY");
    }
    args.push(...rbFArray(options));
    return args;
  },
};
