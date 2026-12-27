import { rbClassNewInstance, rbObjDup, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbBlockGivenP, Hash } from "@blazetrails/ruby-compat/hash";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbFSend, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { uniq } from "@blazetrails/ruby-compat/array";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import type { Key } from "./commands.js";
import type { SortOptions } from "./commands/keys.js";
import type { BlessScanOptions } from "./commands/bless.js";
import type { ExpireCondition, TtlOptions } from "./commands/hashes.js";
import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { BaseConnectionError, CommandError, ConnectionError, SubscriptionError } from "./errors.js";
import { HashRing } from "./hash-ring.js";
import { Redis, type RedisOptions } from "./redis.js";
import { VERSION } from "./version.js";

type PopOptions = { modifier?: string; count?: number | null };
type DistributedOptions = RedisOptions & { tag?: RegExp; ring?: HashRing<Redis> };

const HOTKEYS_NOT_SUPPORTED =
  "HOTKEYS commands are not supported on Redis::Distributed: the tracking " +
  "session is state of a single server. Call them on one node, " +
  "e.g. distributed.nodes.first.hotkeys_start(...).";

const EVAL_METHODS = {
  eval: "eval",
  evalsha: "evalsha",
  fcall: "fcall",
  fcall_ro: "fcallRo",
} as const;

export class CannotDistribute extends RuntimeError {
  /** @internal */
  private _command: string;

  constructor(command: string) {
    super();
    this._command = command;
  }

  override get message(): string {
    return (
      `${this._command.toUpperCase()} cannot be used in Redis::Distributed because the keys involved need ` +
      "to be on the same server or because we cannot guarantee that the operation will be atomic."
    );
  }
}

export class Distributed {
  static readonly CannotDistribute = CannotDistribute;

  readonly ring: HashRing<Redis>;
  /** @internal */
  private _tag: RegExp;
  /** @internal */
  private _nodeConfigs: (string | RedisOptions)[];
  /** @internal */
  private _defaultOptions: DistributedOptions;
  /** @internal */
  private _subscribedNode: Redis | null;
  /** @internal */
  private _watchKey: string | null;
  /** @internal */
  private _releasedWatchKey: string | null = null;
  /** @internal */
  private _himportFieldsets: Map<string, unknown[]>;

  static new<T extends Distributed>(
    this: { prototype: T },
    nodeConfigs: (string | RedisOptions)[],
    options: DistributedOptions = {},
  ): T | Promise<T> {
    const distributed = rbClassNewInstance(this, nodeConfigs, options);
    const each = (index: number): T | Promise<T> => {
      if (index === nodeConfigs.length) return distributed;
      const added = distributed.addNode(nodeConfigs[index]);
      return added ? added.then(() => each(index + 1)) : each(index + 1);
    };
    return each(0);
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   */
  protected constructor(nodeConfigs: (string | RedisOptions)[], options: DistributedOptions = {}) {
    this._tag = options.tag ?? /^\{(.+?)\}/;
    this.ring = options.ring ?? new HashRing<Redis>();
    this._nodeConfigs = nodeConfigs.map((nodeConfig) => rbObjDup(nodeConfig));
    this._defaultOptions = { ...options };
    this._himportFieldsets = new Map();
    this._subscribedNode = null;
    this._watchKey = null;
  }

  nodeFor(key: unknown): Redis {
    key = this.keyTag(rbObjAsString(key)) ?? rbObjAsString(key);
    if (this._watchKey != null && !rbEqual(this._watchKey, key))
      throw new CannotDistribute("watch");

    return this.ring.getNode(key as string);
  }

  get nodes(): Redis[] {
    return this.ring.nodes;
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm loop — PERMANENT
   */
  addNode(options: string | RedisOptions): void | Promise<void> {
    if (typeof options === "string") options = { url: options };
    options = { ...this._defaultOptions, ...options };
    delete (options as DistributedOptions).tag;
    delete (options as DistributedOptions).ring;
    const node = new Redis(options);
    const fieldsets = this._himportFieldsets;
    const { config } = node._client;
    if (fieldsets.size === 0 && (config.id != null || config.isResolved()))
      return this.ring.addNode(node);
    return (async () => {
      for (const [name, fields] of fieldsets) await node.himportPrepare(name, fields);
      while (config.id == null && !config.isResolved()) await config.serverKey;
      this.ring.addNode(node);
    })();
  }

  select(db: number): Promise<unknown[]> {
    return this.onEachNode("select", db);
  }

  ping(): Promise<unknown[]> {
    return this.onEachNode("ping");
  }

  echo(value: unknown): Promise<unknown[]> {
    return this.onEachNode("echo", value);
  }

  quit(): Promise<unknown[]> {
    return this.onEachNode("quit");
  }

  close(): Promise<unknown[]> {
    return this.onEachNode("close");
  }

  bgsave(): Promise<unknown[]> {
    return this.onEachNode("bgsave");
  }

  dbsize(): Promise<unknown[]> {
    return this.onEachNode("dbsize");
  }

  flushall(): Promise<unknown[]> {
    return this.onEachNode("flushall");
  }

  flushdb(): Promise<unknown[]> {
    return this.onEachNode("flushdb");
  }

  info(...sections: unknown[]): Promise<unknown[]> {
    return this.onEachNode("info", ...sections);
  }

  lastsave(): Promise<unknown[]> {
    return this.onEachNode("lastsave");
  }

  monitor(): never {
    throw new NotImplementedError();
  }

  hotkeysStart(_options: Record<string, unknown> = {}): never {
    throw new NotImplementedError(HOTKEYS_NOT_SUPPORTED);
  }

  hotkeysGet(): never {
    throw new NotImplementedError(HOTKEYS_NOT_SUPPORTED);
  }

  hotkeysStop(): never {
    throw new NotImplementedError(HOTKEYS_NOT_SUPPORTED);
  }

  hotkeysReset(): never {
    throw new NotImplementedError(HOTKEYS_NOT_SUPPORTED);
  }

  save(): Promise<unknown[]> {
    return this.onEachNode("save");
  }

  waitaof(numlocal: unknown, numreplicas: unknown, timeout: unknown): Promise<unknown[]> {
    return this.onEachNode("waitaof", numlocal, numreplicas, timeout);
  }

  time(): Promise<unknown[]> {
    return this.onEachNode("time");
  }

  persist(...args: Parameters<Redis["persist"]>): ReturnType<Redis["persist"]> {
    return this.nodeFor(args[0]).persist(...args);
  }

  expire(...args: Parameters<Redis["expire"]>): ReturnType<Redis["expire"]> {
    return this.nodeFor(args[0]).expire(...args);
  }

  expireat(...args: Parameters<Redis["expireat"]>): ReturnType<Redis["expireat"]> {
    return this.nodeFor(args[0]).expireat(...args);
  }

  expiretime(...args: Parameters<Redis["expiretime"]>): ReturnType<Redis["expiretime"]> {
    return this.nodeFor(args[0]).expiretime(...args);
  }

  ttl(...args: Parameters<Redis["ttl"]>): ReturnType<Redis["ttl"]> {
    return this.nodeFor(args[0]).ttl(...args);
  }

  pexpire(...args: Parameters<Redis["pexpire"]>): ReturnType<Redis["pexpire"]> {
    return this.nodeFor(args[0]).pexpire(...args);
  }

  pexpireat(...args: Parameters<Redis["pexpireat"]>): ReturnType<Redis["pexpireat"]> {
    return this.nodeFor(args[0]).pexpireat(...args);
  }

  pexpiretime(...args: Parameters<Redis["pexpiretime"]>): ReturnType<Redis["pexpiretime"]> {
    return this.nodeFor(args[0]).pexpiretime(...args);
  }

  pttl(...args: Parameters<Redis["pttl"]>): ReturnType<Redis["pttl"]> {
    return this.nodeFor(args[0]).pttl(...args);
  }

  dump(...args: Parameters<Redis["dump"]>): ReturnType<Redis["dump"]> {
    return this.nodeFor(args[0]).dump(...args);
  }

  restore(...args: Parameters<Redis["restore"]>): ReturnType<Redis["restore"]> {
    return this.nodeFor(args[0]).restore(...args);
  }

  migrate(_key: unknown, _options: unknown): never {
    throw new CannotDistribute("migrate");
  }

  async del(...args: unknown[]): Promise<number> {
    args = args.flat(1);
    const keysPerNode = groupBy(args, (key) => this.nodeFor(key));
    let sum = 0;
    for (const [node, keys] of keysPerNode) sum += await node.del(...(keys as Key[]));
    return sum;
  }

  async unlink(...args: unknown[]): Promise<number> {
    args = args.flat(1);
    const keysPerNode = groupBy(args, (key) => this.nodeFor(key));
    let sum = 0;
    for (const [node, keys] of keysPerNode) sum += await node.unlink(...(keys as Key[]));
    return sum;
  }

  async exists(...args: unknown[]): Promise<number> {
    args = args.flat(1);
    const keysPerNode = groupBy(args, (key) => this.nodeFor(key));
    let sum = 0;
    for (const [node, keys] of keysPerNode) sum += await node.exists(...(keys as Key[]));
    return sum;
  }

  async isExists(...args: unknown[]): Promise<boolean> {
    args = args.flat(1);
    const keysPerNode = groupBy(args, (key) => this.nodeFor(key));
    for (const [node, keys] of keysPerNode) {
      if (await node.isExists(...(keys as Key[]))) return true;
    }
    return false;
  }

  async keys(glob: string = "*"): Promise<string[]> {
    return (await this.onEachNode("keys", glob)).flat(Infinity) as string[];
  }

  move(...args: Parameters<Redis["move"]>): ReturnType<Redis["move"]> {
    return this.nodeFor(args[0]).move(...args);
  }

  copy(...args: Parameters<Redis["copy"]>): ReturnType<Redis["copy"]> {
    return this.ensureSameNode("copy", [args[0], args[1]], (node) => node.copy(...args));
  }

  randomkey(): never {
    throw new CannotDistribute("randomkey");
  }

  rename(...args: Parameters<Redis["rename"]>): ReturnType<Redis["rename"]> {
    return this.ensureSameNode("rename", [args[0], args[1]], (node) => node.rename(...args));
  }

  renamenx(...args: Parameters<Redis["renamenx"]>): ReturnType<Redis["renamenx"]> {
    return this.ensureSameNode("renamenx", [args[0], args[1]], (node) => node.renamenx(...args));
  }

  sort(key: Key, options: SortOptions = {}): Promise<unknown> {
    return this.ensureSameNode("sort", this.sortKeys(key, options), (node) =>
      node.sort(key, options),
    );
  }

  sortRo(key: Key, options: Omit<SortOptions, "store"> = {}): Promise<unknown> {
    return this.ensureSameNode("sort_ro", this.sortKeys(key, options), (node) =>
      node.sortRo(key, options),
    );
  }

  type(...args: Parameters<Redis["type"]>): ReturnType<Redis["type"]> {
    return this.nodeFor(args[0]).type(...args);
  }

  decr(...args: Parameters<Redis["decr"]>): ReturnType<Redis["decr"]> {
    return this.nodeFor(args[0]).decr(...args);
  }

  decrby(...args: Parameters<Redis["decrby"]>): ReturnType<Redis["decrby"]> {
    return this.nodeFor(args[0]).decrby(...args);
  }

  incr(...args: Parameters<Redis["incr"]>): ReturnType<Redis["incr"]> {
    return this.nodeFor(args[0]).incr(...args);
  }

  incrby(...args: Parameters<Redis["incrby"]>): ReturnType<Redis["incrby"]> {
    return this.nodeFor(args[0]).incrby(...args);
  }

  incrbyfloat(...args: Parameters<Redis["incrbyfloat"]>): ReturnType<Redis["incrbyfloat"]> {
    return this.nodeFor(args[0]).incrbyfloat(...args);
  }

  increx(...args: Parameters<Redis["increx"]>): ReturnType<Redis["increx"]> {
    return this.nodeFor(args[0]).increx(...args);
  }

  set(...args: Parameters<Redis["set"]>): ReturnType<Redis["set"]> {
    return this.nodeFor(args[0]).set(...args);
  }

  setex(...args: Parameters<Redis["setex"]>): ReturnType<Redis["setex"]> {
    return this.nodeFor(args[0]).setex(...args);
  }

  psetex(...args: Parameters<Redis["psetex"]>): ReturnType<Redis["psetex"]> {
    return this.nodeFor(args[0]).psetex(...args);
  }

  setnx(...args: Parameters<Redis["setnx"]>): ReturnType<Redis["setnx"]> {
    return this.nodeFor(args[0]).setnx(...args);
  }

  mset(..._args: unknown[]): never {
    throw new CannotDistribute("mset");
  }

  mappedMset(_hash: unknown): never {
    throw new CannotDistribute("mapped_mset");
  }

  msetnx(..._args: unknown[]): never {
    throw new CannotDistribute("msetnx");
  }

  mappedMsetnx(_hash: unknown): never {
    throw new CannotDistribute("mapped_msetnx");
  }

  get(...args: Parameters<Redis["get"]>): ReturnType<Redis["get"]> {
    return this.nodeFor(args[0]).get(...args);
  }

  getdel(...args: Parameters<Redis["getdel"]>): ReturnType<Redis["getdel"]> {
    return this.nodeFor(args[0]).getdel(...args);
  }

  getex(...args: Parameters<Redis["getex"]>): ReturnType<Redis["getex"]> {
    return this.nodeFor(args[0]).getex(...args);
  }

  delex(...args: Parameters<Redis["delex"]>): ReturnType<Redis["delex"]> {
    return this.nodeFor(args[0]).delex(...args);
  }

  digest(...args: Parameters<Redis["digest"]>): ReturnType<Redis["digest"]> {
    return this.nodeFor(args[0]).digest(...args);
  }

  jsonSet(...args: Parameters<Redis["jsonSet"]>): ReturnType<Redis["jsonSet"]> {
    return this.nodeFor(args[0]).jsonSet(...args);
  }

  jsonGet(...args: Parameters<Redis["jsonGet"]>): ReturnType<Redis["jsonGet"]> {
    return this.nodeFor(args[0]).jsonGet(...args);
  }

  jsonMset(..._args: unknown[]): never {
    throw new CannotDistribute("json_mset");
  }

  async jsonMget(...keys: unknown[]): Promise<unknown[]> {
    const options = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as { raw?: boolean };
    const path = keys.pop();
    keys = keys.flat(1);
    const values = new Map<unknown, unknown>();
    for (const [node, subkeys] of groupBy(keys, (key) => this.nodeFor(key))) {
      (await node.jsonMget(...subkeys, path, options)).forEach((value, i) => {
        values.set(subkeys[i], value);
      });
    }
    return keys.map((key) => values.get(key) ?? null);
  }

  jsonDel(...args: Parameters<Redis["jsonDel"]>): ReturnType<Redis["jsonDel"]> {
    return this.nodeFor(args[0]).jsonDel(...args);
  }

  jsonForget(...args: Parameters<Redis["jsonForget"]>): ReturnType<Redis["jsonForget"]> {
    return this.nodeFor(args[0]).jsonForget(...args);
  }

  jsonClear(...args: Parameters<Redis["jsonClear"]>): ReturnType<Redis["jsonClear"]> {
    return this.nodeFor(args[0]).jsonClear(...args);
  }

  jsonMerge(...args: Parameters<Redis["jsonMerge"]>): ReturnType<Redis["jsonMerge"]> {
    return this.nodeFor(args[0]).jsonMerge(...args);
  }

  jsonArrappend(...args: Parameters<Redis["jsonArrappend"]>): ReturnType<Redis["jsonArrappend"]> {
    return this.nodeFor(args[0]).jsonArrappend(...args);
  }

  jsonArrindex(...args: Parameters<Redis["jsonArrindex"]>): ReturnType<Redis["jsonArrindex"]> {
    return this.nodeFor(args[0]).jsonArrindex(...args);
  }

  jsonArrinsert(...args: Parameters<Redis["jsonArrinsert"]>): ReturnType<Redis["jsonArrinsert"]> {
    return this.nodeFor(args[0]).jsonArrinsert(...args);
  }

  jsonArrlen(...args: Parameters<Redis["jsonArrlen"]>): ReturnType<Redis["jsonArrlen"]> {
    return this.nodeFor(args[0]).jsonArrlen(...args);
  }

  jsonArrpop(...args: Parameters<Redis["jsonArrpop"]>): ReturnType<Redis["jsonArrpop"]> {
    return this.nodeFor(args[0]).jsonArrpop(...args);
  }

  jsonArrtrim(...args: Parameters<Redis["jsonArrtrim"]>): ReturnType<Redis["jsonArrtrim"]> {
    return this.nodeFor(args[0]).jsonArrtrim(...args);
  }

  jsonNumincrby(...args: Parameters<Redis["jsonNumincrby"]>): ReturnType<Redis["jsonNumincrby"]> {
    return this.nodeFor(args[0]).jsonNumincrby(...args);
  }

  jsonType(...args: Parameters<Redis["jsonType"]>): ReturnType<Redis["jsonType"]> {
    return this.nodeFor(args[0]).jsonType(...args);
  }

  jsonObjkeys(...args: Parameters<Redis["jsonObjkeys"]>): ReturnType<Redis["jsonObjkeys"]> {
    return this.nodeFor(args[0]).jsonObjkeys(...args);
  }

  jsonObjlen(...args: Parameters<Redis["jsonObjlen"]>): ReturnType<Redis["jsonObjlen"]> {
    return this.nodeFor(args[0]).jsonObjlen(...args);
  }

  jsonStrlen(...args: Parameters<Redis["jsonStrlen"]>): ReturnType<Redis["jsonStrlen"]> {
    return this.nodeFor(args[0]).jsonStrlen(...args);
  }

  jsonStrappend(...args: Parameters<Redis["jsonStrappend"]>): ReturnType<Redis["jsonStrappend"]> {
    return this.nodeFor(args[0]).jsonStrappend(...args);
  }

  jsonToggle(...args: Parameters<Redis["jsonToggle"]>): ReturnType<Redis["jsonToggle"]> {
    return this.nodeFor(args[0]).jsonToggle(...args);
  }

  jsonDebugMemory(
    ...args: Parameters<Redis["jsonDebugMemory"]>
  ): ReturnType<Redis["jsonDebugMemory"]> {
    return this.nodeFor(args[0]).jsonDebugMemory(...args);
  }

  async mget(...keys: unknown[]): Promise<unknown[]> {
    keys = keys.flat(1);
    const mapped = await this.mappedMget(...keys);
    return keys.map((key) => mapped[key as string] ?? null);
  }

  async mappedMget(...keys: unknown[]): Promise<Record<string, unknown>> {
    keys = keys.flat(1);
    let results: Record<string, unknown> = {};
    for (const [node, subkeys] of groupBy(keys, (k) => this.nodeFor(k))) {
      results = Object.assign(results, await node.mappedMget(...(subkeys as Key[])));
    }
    return results;
  }

  setrange(...args: Parameters<Redis["setrange"]>): ReturnType<Redis["setrange"]> {
    return this.nodeFor(args[0]).setrange(...args);
  }

  getrange(...args: Parameters<Redis["getrange"]>): ReturnType<Redis["getrange"]> {
    return this.nodeFor(args[0]).getrange(...args);
  }

  setbit(...args: Parameters<Redis["setbit"]>): ReturnType<Redis["setbit"]> {
    return this.nodeFor(args[0]).setbit(...args);
  }

  getbit(...args: Parameters<Redis["getbit"]>): ReturnType<Redis["getbit"]> {
    return this.nodeFor(args[0]).getbit(...args);
  }

  append(...args: Parameters<Redis["append"]>): ReturnType<Redis["append"]> {
    return this.nodeFor(args[0]).append(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  bitcount(
    key: Key,
    start: number = 0,
    stop: number = -1,
    { scale = null, ...rest }: Parameters<Redis["bitcount"]>[3] = {},
  ): Promise<number> {
    rbGetKwargs(rest, []);
    return this.nodeFor(key).bitcount(key, start, stop, { scale });
  }

  bitop(operation: string, destkey: Key, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    return this.ensureSameNode("bitop", [destkey, ...keys], (node) =>
      node.bitop(operation, destkey, keys),
    );
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  bitpos(
    key: Key,
    bit: number,
    start: number | null = null,
    stop: number | null = null,
    { scale = null, ...rest }: Parameters<Redis["bitpos"]>[4] = {},
  ): Promise<number> {
    rbGetKwargs(rest, []);
    return this.nodeFor(key).bitpos(key, bit, start, stop, { scale });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  bitrangeintarray(
    key: Key,
    start: number,
    stop: number,
    {
      scale = null,
      limit = null,
      zeros = false,
      ...rest
    }: Parameters<Redis["bitrangeintarray"]>[3] = {},
  ): Promise<number[]> {
    rbGetKwargs(rest, []);
    return this.nodeFor(key).bitrangeintarray(key, start, stop, { scale, limit, zeros });
  }

  getset(...args: Parameters<Redis["getset"]>): ReturnType<Redis["getset"]> {
    return this.nodeFor(args[0]).getset(...args);
  }

  strlen(...args: Parameters<Redis["strlen"]>): ReturnType<Redis["strlen"]> {
    return this.nodeFor(args[0]).strlen(...args);
  }

  lcs(...args: Parameters<Redis["lcs"]>): ReturnType<Redis["lcs"]> {
    return this.ensureSameNode("lcs", [args[0], args[1]], (node) => node.lcs(...args));
  }

  llen(...args: Parameters<Redis["llen"]>): ReturnType<Redis["llen"]> {
    return this.nodeFor(args[0]).llen(...args);
  }

  lmove(...args: Parameters<Redis["lmove"]>): ReturnType<Redis["lmove"]> {
    return this.ensureSameNode("lmove", [args[0], args[1]], (node) => node.lmove(...args));
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  lmovem(
    source: Key,
    destination: Key,
    whereSource: Parameters<Redis["lmovem"]>[2],
    whereDestination: Parameters<Redis["lmovem"]>[3],
    {
      count = null,
      exactly = null,
      order = null,
      ...rest
    }: { count?: number | null; exactly?: number | null; order?: string | null } = {},
  ): Promise<string[] | null> {
    rbGetKwargs(rest, []);
    return this.ensureSameNode("lmovem", [source, destination], (node) =>
      node.lmovem(source, destination, whereSource, whereDestination, { count, exactly, order }),
    );
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  blmove(
    source: Key,
    destination: Key,
    whereSource: Parameters<Redis["blmove"]>[2],
    whereDestination: Parameters<Redis["blmove"]>[3],
    { timeout = 0, ...rest }: { timeout?: number } = {},
  ): Promise<string | null> {
    rbGetKwargs(rest, []);
    return this.ensureSameNode("lmove", [source, destination], (node) =>
      node.blmove(source, destination, whereSource, whereDestination, { timeout }),
    );
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  blmovem(
    source: Key,
    destination: Key,
    whereSource: Parameters<Redis["blmovem"]>[2],
    whereDestination: Parameters<Redis["blmovem"]>[3],
    {
      timeout = 0,
      count = null,
      exactly = null,
      order = null,
      ...rest
    }: Parameters<Redis["blmovem"]>[4] = {},
  ): Promise<string[] | null> {
    rbGetKwargs(rest, []);
    return this.ensureSameNode("blmovem", [source, destination], (node) =>
      node.blmovem(source, destination, whereSource, whereDestination, {
        timeout,
        count,
        exactly,
        order,
      }),
    );
  }

  lpush(...args: Parameters<Redis["lpush"]>): ReturnType<Redis["lpush"]> {
    return this.nodeFor(args[0]).lpush(...args);
  }

  lpushx(...args: Parameters<Redis["lpushx"]>): ReturnType<Redis["lpushx"]> {
    return this.nodeFor(args[0]).lpushx(...args);
  }

  rpush(...args: Parameters<Redis["rpush"]>): ReturnType<Redis["rpush"]> {
    return this.nodeFor(args[0]).rpush(...args);
  }

  rpushx(...args: Parameters<Redis["rpushx"]>): ReturnType<Redis["rpushx"]> {
    return this.nodeFor(args[0]).rpushx(...args);
  }

  lpop(...args: Parameters<Redis["lpop"]>): ReturnType<Redis["lpop"]> {
    return this.nodeFor(args[0]).lpop(...args);
  }

  rpop(...args: Parameters<Redis["rpop"]>): ReturnType<Redis["rpop"]> {
    return this.nodeFor(args[0]).rpop(...args);
  }

  rpoplpush(...args: Parameters<Redis["rpoplpush"]>): ReturnType<Redis["rpoplpush"]> {
    return this.ensureSameNode("rpoplpush", [args[0], args[1]], (node) => node.rpoplpush(...args));
  }

  /** @internal */
  protected async _bpop(
    cmd: "blpop" | "brpop" | "bzpopmax" | "bzpopmin",
    args: unknown[],
  ): Promise<unknown> {
    let timeout: unknown = null;
    const last = args.at(-1);
    if (rbObjIsKindOf(last, Hash)) {
      const options = args.pop() as { timeout?: unknown };
      timeout = options.timeout;
    }

    args = args.flat(1);

    return await this.ensureSameNode(cmd, args, (node) => {
      if (timeout != null) {
        return node[cmd](args, { timeout });
      } else {
        return node[cmd](args);
      }
    });
  }

  async blpop(...args: unknown[]): Promise<unknown> {
    return await this._bpop("blpop", args);
  }

  /** @missingRailsCall call — PERMANENT */
  bzpopmax(...args: unknown[]): Promise<unknown> {
    return this._bpop("bzpopmax", args);
  }

  /** @missingRailsCall call — PERMANENT */
  bzpopmin(...args: unknown[]): Promise<unknown> {
    return this._bpop("bzpopmin", args);
  }

  async brpop(...args: unknown[]): Promise<unknown> {
    return await this._bpop("brpop", args);
  }

  brpoplpush(source: Key, destination: Key, options: { timeout?: number } = {}): Promise<unknown> {
    return this.ensureSameNode("brpoplpush", [source, destination], (node) =>
      node.brpoplpush(source, destination, options),
    );
  }

  lindex(...args: Parameters<Redis["lindex"]>): ReturnType<Redis["lindex"]> {
    return this.nodeFor(args[0]).lindex(...args);
  }

  linsert(...args: Parameters<Redis["linsert"]>): ReturnType<Redis["linsert"]> {
    return this.nodeFor(args[0]).linsert(...args);
  }

  lrange(...args: Parameters<Redis["lrange"]>): ReturnType<Redis["lrange"]> {
    return this.nodeFor(args[0]).lrange(...args);
  }

  lrem(...args: Parameters<Redis["lrem"]>): ReturnType<Redis["lrem"]> {
    return this.nodeFor(args[0]).lrem(...args);
  }

  lset(...args: Parameters<Redis["lset"]>): ReturnType<Redis["lset"]> {
    return this.nodeFor(args[0]).lset(...args);
  }

  ltrim(...args: Parameters<Redis["ltrim"]>): ReturnType<Redis["ltrim"]> {
    return this.nodeFor(args[0]).ltrim(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  blmpop(timeout: number, ...keysAndOptions: unknown[]): Promise<unknown> {
    const {
      modifier = "LEFT",
      count = null,
      ...rest
    } = (rbObjIsKindOf(keysAndOptions.at(-1), Hash) ? keysAndOptions.pop() : {}) as PopOptions;
    rbGetKwargs(rest, []);
    const keys = keysAndOptions;
    return this.ensureSameNode("blmpop", keys, (node) =>
      node.blmpop(timeout, ...keys, { modifier, count }),
    );
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  lmpop(...keysAndOptions: unknown[]): Promise<unknown> {
    const {
      modifier = "LEFT",
      count = null,
      ...rest
    } = (rbObjIsKindOf(keysAndOptions.at(-1), Hash) ? keysAndOptions.pop() : {}) as PopOptions;
    rbGetKwargs(rest, []);
    const keys = keysAndOptions;
    return this.ensureSameNode("lmpop", keys, (node) => node.lmpop(...keys, { modifier, count }));
  }

  scard(...args: Parameters<Redis["scard"]>): ReturnType<Redis["scard"]> {
    return this.nodeFor(args[0]).scard(...args);
  }

  sadd(...args: Parameters<Redis["sadd"]>): ReturnType<Redis["sadd"]> {
    return this.nodeFor(args[0]).sadd(...args);
  }

  isSadd(...args: Parameters<Redis["isSadd"]>): ReturnType<Redis["isSadd"]> {
    return this.nodeFor(args[0]).isSadd(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  saddex(key: Key, ...members: unknown[]): Promise<number> {
    const { mnx, mxx, ex, px, exat, pxat, keepttl, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as TtlOptions & { mnx?: boolean; mxx?: boolean; keepttl?: boolean };
    rbGetKwargs(rest, []);
    return this.nodeFor(key).saddex(key, ...members, { mnx, mxx, ex, px, exat, pxat, keepttl });
  }

  srem(...args: Parameters<Redis["srem"]>): ReturnType<Redis["srem"]> {
    return this.nodeFor(args[0]).srem(...args);
  }

  isSrem(...args: Parameters<Redis["isSrem"]>): ReturnType<Redis["isSrem"]> {
    return this.nodeFor(args[0]).isSrem(...args);
  }

  spop(...args: Parameters<Redis["spop"]>): ReturnType<Redis["spop"]> {
    return this.nodeFor(args[0]).spop(...args);
  }

  srandmember(...args: Parameters<Redis["srandmember"]>): ReturnType<Redis["srandmember"]> {
    return this.nodeFor(args[0]).srandmember(...args);
  }

  smove(...args: Parameters<Redis["smove"]>): ReturnType<Redis["smove"]> {
    return this.ensureSameNode("smove", [args[0], args[1]], (node) => node.smove(...args));
  }

  sismember(...args: Parameters<Redis["sismember"]>): ReturnType<Redis["sismember"]> {
    return this.nodeFor(args[0]).sismember(...args);
  }

  smismember(...args: Parameters<Redis["smismember"]>): ReturnType<Redis["smismember"]> {
    return this.nodeFor(args[0]).smismember(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  sexpire(key: Key, ttl: unknown, ...members: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    return this.nodeFor(key).sexpire(key, ttl, ...members, { nx, xx, gt, lt });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  spexpire(key: Key, ttl: unknown, ...members: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    return this.nodeFor(key).spexpire(key, ttl, ...members, { nx, xx, gt, lt });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  sexpireat(key: Key, unixTimeSeconds: unknown, ...members: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    return this.nodeFor(key).sexpireat(key, unixTimeSeconds, ...members, { nx, xx, gt, lt });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  spexpireat(key: Key, unixTimeMilliseconds: unknown, ...members: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(members.at(-1), Hash) ? members.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    return this.nodeFor(key).spexpireat(key, unixTimeMilliseconds, ...members, { nx, xx, gt, lt });
  }

  sttl(...args: Parameters<Redis["sttl"]>): ReturnType<Redis["sttl"]> {
    return this.nodeFor(args[0]).sttl(...args);
  }

  spttl(...args: Parameters<Redis["spttl"]>): ReturnType<Redis["spttl"]> {
    return this.nodeFor(args[0]).spttl(...args);
  }

  sexpiretime(...args: Parameters<Redis["sexpiretime"]>): ReturnType<Redis["sexpiretime"]> {
    return this.nodeFor(args[0]).sexpiretime(...args);
  }

  spexpiretime(...args: Parameters<Redis["spexpiretime"]>): ReturnType<Redis["spexpiretime"]> {
    return this.nodeFor(args[0]).spexpiretime(...args);
  }

  spersist(...args: Parameters<Redis["spersist"]>): ReturnType<Redis["spersist"]> {
    return this.nodeFor(args[0]).spersist(...args);
  }

  smembers(...args: Parameters<Redis["smembers"]>): ReturnType<Redis["smembers"]> {
    return this.nodeFor(args[0]).smembers(...args);
  }

  sscan(...args: Parameters<Redis["sscan"]>): ReturnType<Redis["sscan"]> {
    return this.nodeFor(args[0]).sscan(...args);
  }

  sscanEach(...args: Parameters<Redis["sscanEach"]>): ReturnType<Redis["sscanEach"]> {
    return this.nodeFor(args[0]).sscanEach(...args);
  }

  sdiff(...keys: unknown[]): Promise<string[]> {
    keys = keys.flat(1);
    return this.ensureSameNode("sdiff", keys, (node) => node.sdiff(keys));
  }

  sdiffstore(destination: string, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    return this.ensureSameNode("sdiffstore", [destination, ...keys], (node) =>
      node.sdiffstore(destination, keys),
    );
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  sdiffcard(...keys: unknown[]): Promise<number> {
    const { limit = null, ...rest } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as {
      limit?: number | null;
    };
    rbGetKwargs(rest, []);
    keys = keys.flat(1);
    return this.ensureSameNode("sdiffcard", keys, (node) => node.sdiffcard(keys, { limit }));
  }

  sinter(...keys: unknown[]): Promise<string[]> {
    keys = keys.flat(1);
    return this.ensureSameNode("sinter", keys, (node) => node.sinter(keys));
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  sintercard(...keysAndOptions: unknown[]): Promise<number> {
    const last = keysAndOptions.at(-1);
    const { limit = null, ...rest } = (rbObjIsKindOf(last, Hash) ? keysAndOptions.pop() : {}) as {
      limit?: number | null;
    };
    rbGetKwargs(rest, []);
    const keys = keysAndOptions.flat(1);
    return this.ensureSameNode("sintercard", keys, (node) => node.sintercard(keys, { limit }));
  }

  sinterstore(destination: string, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    return this.ensureSameNode("sinterstore", [destination, ...keys], (node) =>
      node.sinterstore(destination, keys),
    );
  }

  sunion(...keys: unknown[]): Promise<string[]> {
    keys = keys.flat(1);
    return this.ensureSameNode("sunion", keys, (node) => node.sunion(keys));
  }

  sunionstore(destination: string, ...keys: unknown[]): Promise<number> {
    keys = keys.flat(1);
    return this.ensureSameNode("sunionstore", [destination, ...keys], (node) =>
      node.sunionstore(destination, keys),
    );
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  sunioncard(...keys: unknown[]): Promise<number> {
    const {
      approx = false,
      limit = null,
      ...rest
    } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as {
      approx?: boolean;
      limit?: number | null;
    };
    rbGetKwargs(rest, []);
    keys = keys.flat(1);
    return this.ensureSameNode("sunioncard", keys, (node) =>
      node.sunioncard(keys, { approx, limit }),
    );
  }

  zcard(...args: Parameters<Redis["zcard"]>): ReturnType<Redis["zcard"]> {
    return this.nodeFor(args[0]).zcard(...args);
  }

  zadd(...args: Parameters<Redis["zadd"]>): ReturnType<Redis["zadd"]> {
    return this.nodeFor(args[0]).zadd(...args);
  }

  zincrby(...args: Parameters<Redis["zincrby"]>): ReturnType<Redis["zincrby"]> {
    return this.nodeFor(args[0]).zincrby(...args);
  }

  zrem(...args: Parameters<Redis["zrem"]>): ReturnType<Redis["zrem"]> {
    return this.nodeFor(args[0]).zrem(...args);
  }

  zscore(...args: Parameters<Redis["zscore"]>): ReturnType<Redis["zscore"]> {
    return this.nodeFor(args[0]).zscore(...args);
  }

  zrandmember(...args: Parameters<Redis["zrandmember"]>): ReturnType<Redis["zrandmember"]> {
    return this.nodeFor(args[0]).zrandmember(...args);
  }

  zmscore(...args: Parameters<Redis["zmscore"]>): ReturnType<Redis["zmscore"]> {
    return this.nodeFor(args[0]).zmscore(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  bzmpop(timeout: number, ...keys: unknown[]): Promise<unknown> {
    const {
      modifier = "MIN",
      count = null,
      ...rest
    } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as PopOptions;
    rbGetKwargs(rest, []);
    return this.ensureSameNode("bzmpop", keys, (node) =>
      node.bzmpop(timeout, ...keys, { modifier, count }),
    );
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  zmpop(...keys: unknown[]): Promise<unknown> {
    const {
      modifier = "MIN",
      count = null,
      ...rest
    } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as PopOptions;
    rbGetKwargs(rest, []);
    return this.ensureSameNode("zmpop", keys, (node) => node.zmpop(...keys, { modifier, count }));
  }

  zmove(
    source: Key,
    destination: Key,
    options: Parameters<Redis["zmove"]>[2] = {},
  ): ReturnType<Redis["zmove"]> {
    return this.ensureSameNode("zmove", [source, destination], (node) =>
      node.zmove(source, destination, options),
    );
  }

  bzmove(
    source: Key,
    destination: Key,
    options: Parameters<Redis["bzmove"]>[2] = {},
  ): ReturnType<Redis["bzmove"]> {
    return this.ensureSameNode("bzmove", [source, destination], (node) =>
      node.bzmove(source, destination, options),
    );
  }

  zmovemember(
    source: Key,
    destination: Key,
    members: unknown,
    options: Parameters<Redis["zmovemember"]>[3] = {},
  ): ReturnType<Redis["zmovemember"]> {
    return this.ensureSameNode("zmovemember", [source, destination], (node) =>
      node.zmovemember(source, destination, members, options),
    );
  }

  zrange(...args: Parameters<Redis["zrange"]>): ReturnType<Redis["zrange"]> {
    return this.nodeFor(args[0]).zrange(...args);
  }

  zrangestore(...args: Parameters<Redis["zrangestore"]>): ReturnType<Redis["zrangestore"]> {
    return this.ensureSameNode("zrangestore", [args[0], args[1]], (node) =>
      node.zrangestore(...args),
    );
  }

  zrevrange(...args: Parameters<Redis["zrevrange"]>): ReturnType<Redis["zrevrange"]> {
    return this.nodeFor(args[0]).zrevrange(...args);
  }

  zrank(...args: Parameters<Redis["zrank"]>): ReturnType<Redis["zrank"]> {
    return this.nodeFor(args[0]).zrank(...args);
  }

  zrevrank(...args: Parameters<Redis["zrevrank"]>): ReturnType<Redis["zrevrank"]> {
    return this.nodeFor(args[0]).zrevrank(...args);
  }

  zremrangebyrank(
    ...args: Parameters<Redis["zremrangebyrank"]>
  ): ReturnType<Redis["zremrangebyrank"]> {
    return this.nodeFor(args[0]).zremrangebyrank(...args);
  }

  zrangebyscore(...args: Parameters<Redis["zrangebyscore"]>): ReturnType<Redis["zrangebyscore"]> {
    return this.nodeFor(args[0]).zrangebyscore(...args);
  }

  zrevrangebyscore(
    ...args: Parameters<Redis["zrevrangebyscore"]>
  ): ReturnType<Redis["zrevrangebyscore"]> {
    return this.nodeFor(args[0]).zrevrangebyscore(...args);
  }

  zremrangebyscore(
    ...args: Parameters<Redis["zremrangebyscore"]>
  ): ReturnType<Redis["zremrangebyscore"]> {
    return this.nodeFor(args[0]).zremrangebyscore(...args);
  }

  zcount(...args: Parameters<Redis["zcount"]>): ReturnType<Redis["zcount"]> {
    return this.nodeFor(args[0]).zcount(...args);
  }

  zinter(...keys: unknown[]): ReturnType<Redis["zinter"]> {
    const options = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as Record<string, unknown>;
    keys = keys.flat(1);
    return this.ensureSameNode("zinter", keys, (node) => node.zinter(keys, options));
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  zintercard(...keys: unknown[]): Promise<number> {
    const { limit = null, ...rest } = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as {
      limit?: number | null;
    };
    rbGetKwargs(rest, []);
    keys = keys.flat(1);
    return this.ensureSameNode("zintercard", keys, (node) => node.zintercard(keys, { limit }));
  }

  zinterstore(destination: Key, ...keys: unknown[]): Promise<number> {
    const options = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as Record<string, unknown>;
    keys = keys.flat(1);
    return this.ensureSameNode("zinterstore", [destination, ...keys], (node) =>
      node.zinterstore(destination, keys, options),
    );
  }

  zunion(...keys: unknown[]): ReturnType<Redis["zunion"]> {
    const options = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as Record<string, unknown>;
    keys = keys.flat(1);
    return this.ensureSameNode("zunion", keys, (node) => node.zunion(keys, options));
  }

  zunionstore(destination: Key, ...keys: unknown[]): Promise<number> {
    const options = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as Record<string, unknown>;
    keys = keys.flat(1);
    return this.ensureSameNode("zunionstore", [destination, ...keys], (node) =>
      node.zunionstore(destination, keys, options),
    );
  }

  zdiff(...keys: unknown[]): ReturnType<Redis["zdiff"]> {
    const options = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as {
      withScores?: boolean;
    };
    keys = keys.flat(1);
    return this.ensureSameNode("zdiff", keys, (node) => node.zdiff(keys, options));
  }

  zdiffstore(destination: Key, ...keys: unknown[]): Promise<number> {
    const options = (rbObjIsKindOf(keys.at(-1), Hash) ? keys.pop() : {}) as Record<string, unknown>;
    keys = keys.flat(1);
    return this.ensureSameNode("zdiffstore", [destination, ...keys], (node) =>
      node.zdiffstore(destination, keys, options),
    );
  }

  hlen(...args: Parameters<Redis["hlen"]>): ReturnType<Redis["hlen"]> {
    return this.nodeFor(args[0]).hlen(...args);
  }

  hset(...args: Parameters<Redis["hset"]>): ReturnType<Redis["hset"]> {
    return this.nodeFor(args[0]).hset(...args);
  }

  hsetnx(...args: Parameters<Redis["hsetnx"]>): ReturnType<Redis["hsetnx"]> {
    return this.nodeFor(args[0]).hsetnx(...args);
  }

  hmset(...args: Parameters<Redis["hmset"]>): ReturnType<Redis["hmset"]> {
    return this.nodeFor(args[0]).hmset(...args);
  }

  mappedHmset(...args: Parameters<Redis["mappedHmset"]>): ReturnType<Redis["mappedHmset"]> {
    return this.nodeFor(args[0]).hmset(args[0], args[1]);
  }

  hget(...args: Parameters<Redis["hget"]>): ReturnType<Redis["hget"]> {
    return this.nodeFor(args[0]).hget(...args);
  }

  hmget(...args: Parameters<Redis["hmget"]>): ReturnType<Redis["hmget"]> {
    return this.nodeFor(args[0]).hmget(...args);
  }

  mappedHmget(...args: Parameters<Redis["mappedHmget"]>): ReturnType<Redis["mappedHmget"]> {
    return this.nodeFor(args[0]).mappedHmget(...args);
  }

  hrandfield(...args: Parameters<Redis["hrandfield"]>): ReturnType<Redis["hrandfield"]> {
    return this.nodeFor(args[0]).hrandfield(...args);
  }

  hdel(...args: Parameters<Redis["hdel"]>): ReturnType<Redis["hdel"]> {
    return this.nodeFor(args[0]).hdel(...args);
  }

  hgetdel(...args: Parameters<Redis["hgetdel"]>): ReturnType<Redis["hgetdel"]> {
    return this.nodeFor(args[0]).hgetdel(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  hgetex(key: Key, ...fields: unknown[]): Promise<unknown[]> {
    const { ex, px, exat, pxat, persist, ...rest } = (
      rbObjIsKindOf(fields.at(-1), Hash) ? fields.pop() : {}
    ) as TtlOptions & { persist?: boolean };
    rbGetKwargs(rest, []);
    fields = fields.flat(1);
    return this.nodeFor(key).hgetex(key, ...fields, { ex, px, exat, pxat, persist });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  hsetex(key: Key, ...attrs: unknown[]): Promise<number> {
    const { fnx, fxx, ex, px, exat, pxat, keepttl, ...rest } = (
      attrs.length > 1 && rbObjIsKindOf(attrs.at(-1), Hash) ? attrs.pop() : {}
    ) as TtlOptions & { fnx?: boolean; fxx?: boolean; keepttl?: boolean };
    rbGetKwargs(rest, []);
    return this.nodeFor(key).hsetex(
      key,
      ...attrs,
      ...(attrs.length > 0 ? [{ fnx, fxx, ex, px, exat, pxat, keepttl }] : []),
    );
  }

  hexists(...args: Parameters<Redis["hexists"]>): ReturnType<Redis["hexists"]> {
    return this.nodeFor(args[0]).hexists(...args);
  }

  hincrby(...args: Parameters<Redis["hincrby"]>): ReturnType<Redis["hincrby"]> {
    return this.nodeFor(args[0]).hincrby(...args);
  }

  hincrbyfloat(...args: Parameters<Redis["hincrbyfloat"]>): ReturnType<Redis["hincrbyfloat"]> {
    return this.nodeFor(args[0]).hincrbyfloat(...args);
  }

  hkeys(...args: Parameters<Redis["hkeys"]>): ReturnType<Redis["hkeys"]> {
    return this.nodeFor(args[0]).hkeys(...args);
  }

  hvals(...args: Parameters<Redis["hvals"]>): ReturnType<Redis["hvals"]> {
    return this.nodeFor(args[0]).hvals(...args);
  }

  hgetall(...args: Parameters<Redis["hgetall"]>): ReturnType<Redis["hgetall"]> {
    return this.nodeFor(args[0]).hgetall(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  hexpire(key: Key, ttl: unknown, ...fields: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(fields.at(-1), Hash) ? fields.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    return this.nodeFor(key).hexpire(key, ttl, ...fields, { nx, xx, gt, lt });
  }

  httl(...args: Parameters<Redis["httl"]>): ReturnType<Redis["httl"]> {
    return this.nodeFor(args[0]).httl(...args);
  }

  hscan(...args: Parameters<Redis["hscan"]>): ReturnType<Redis["hscan"]> {
    return this.nodeFor(args[0]).hscan(...args);
  }

  hscanEach(...args: Parameters<Redis["hscanEach"]>): ReturnType<Redis["hscanEach"]> {
    return this.nodeFor(args[0]).hscanEach(...args);
  }

  hstrlen(key: Key, field: unknown): Promise<number> {
    return (
      this.nodeFor(key) as unknown as { hstrlen(key: Key, field: unknown): Promise<number> }
    ).hstrlen(key, field);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  hpexpire(key: Key, ttl: unknown, ...fields: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(fields.at(-1), Hash) ? fields.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    return this.nodeFor(key).hpexpire(key, ttl, ...fields, { nx, xx, gt, lt });
  }

  hpttl(...args: Parameters<Redis["hpttl"]>): ReturnType<Redis["hpttl"]> {
    return this.nodeFor(args[0]).hpttl(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  hexpireat(key: Key, unixTimeSeconds: unknown, ...fields: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(fields.at(-1), Hash) ? fields.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    return this.nodeFor(key).hexpireat(key, unixTimeSeconds, ...fields, { nx, xx, gt, lt });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  hpexpireat(key: Key, unixTimeMilliseconds: unknown, ...fields: unknown[]): Promise<number[]> {
    const { nx, xx, gt, lt, ...rest } = (
      rbObjIsKindOf(fields.at(-1), Hash) ? fields.pop() : {}
    ) as ExpireCondition;
    rbGetKwargs(rest, []);
    return this.nodeFor(key).hpexpireat(key, unixTimeMilliseconds, ...fields, { nx, xx, gt, lt });
  }

  hexpiretime(...args: Parameters<Redis["hexpiretime"]>): ReturnType<Redis["hexpiretime"]> {
    return this.nodeFor(args[0]).hexpiretime(...args);
  }

  hpexpiretime(...args: Parameters<Redis["hpexpiretime"]>): ReturnType<Redis["hpexpiretime"]> {
    return this.nodeFor(args[0]).hpexpiretime(...args);
  }

  hpersist(...args: Parameters<Redis["hpersist"]>): ReturnType<Redis["hpersist"]> {
    return this.nodeFor(args[0]).hpersist(...args);
  }

  async himportPrepare(fieldsetName: string, ...fields: unknown[]): Promise<unknown[]> {
    fields = fields.flat(1);
    fields = fields.map((field) => rbObjDup(field));
    const results = await this.onEachNode("himportPrepare", fieldsetName, fields);
    this._himportFieldsets.set(String(fieldsetName), Object.freeze(fields) as unknown[]);
    return results;
  }

  himportSet(key: Key, fieldsetName: string, ...values: unknown[]): Promise<string> {
    values = values.flat(1);
    return this.nodeFor(key).himportSet(key, fieldsetName, values);
  }

  async himportDiscard(fieldsetName: string): Promise<unknown[]> {
    const results = await this.onEachNode("himportDiscard", fieldsetName);
    this._himportFieldsets.delete(String(fieldsetName));
    return results;
  }

  async himportDiscardAll(): Promise<unknown[]> {
    const results = await this.onEachNode("himportDiscardAll");
    this._himportFieldsets.clear();
    return results;
  }

  geoadd(...args: Parameters<Redis["geoadd"]>): ReturnType<Redis["geoadd"]> {
    return this.nodeFor(args[0]).geoadd(...args);
  }

  geohash(...args: Parameters<Redis["geohash"]>): ReturnType<Redis["geohash"]> {
    return this.nodeFor(args[0]).geohash(...args);
  }

  geopos(...args: Parameters<Redis["geopos"]>): ReturnType<Redis["geopos"]> {
    return this.nodeFor(args[0]).geopos(...args);
  }

  geodist(...args: Parameters<Redis["geodist"]>): ReturnType<Redis["geodist"]> {
    return this.nodeFor(args[0]).geodist(...args);
  }

  georadius(...args: Parameters<Redis["georadius"]>): ReturnType<Redis["georadius"]> {
    return this.nodeFor(args[0]).georadius(...args);
  }

  georadiusbymember(
    ...args: Parameters<Redis["georadiusbymember"]>
  ): ReturnType<Redis["georadiusbymember"]> {
    return this.nodeFor(args[0]).georadiusbymember(...args);
  }

  geosearch(...args: Parameters<Redis["geosearch"]>): ReturnType<Redis["geosearch"]> {
    return this.nodeFor(args[0]).geosearch(...args);
  }

  geosearchstore(
    ...args: Parameters<Redis["geosearchstore"]>
  ): ReturnType<Redis["geosearchstore"]> {
    return this.ensureSameNode("geosearchstore", [args[0], args[1]], (node) =>
      node.geosearchstore(...args),
    );
  }

  publish(channel: string, message: unknown): Promise<number> {
    return this.nodeFor(channel).publish(channel, message);
  }

  isSubscribed(): boolean {
    return this._subscribedNode != null;
  }

  async subscribe(channel: string, ...channelsAndBlock: unknown[]): Promise<unknown> {
    const channels = channelsAndBlock.filter((c) => !rbBlockGivenP(c)) as string[];
    if (channels.length === 0) {
      this._subscribedNode = this.nodeFor(channel);
      return await this._subscribedNode.subscribe(channel, ...channelsAndBlock);
    } else {
      return await this.ensureSameNode("subscribe", [channel, ...channels], (node) => {
        this._subscribedNode = node;
        return node.subscribe(channel, ...channelsAndBlock);
      });
    }
  }

  async unsubscribe(...channels: string[]): Promise<unknown> {
    if (!this.isSubscribed()) throw new SubscriptionError("Can't unsubscribe if not subscribed.");

    return await this._subscribedNode!.unsubscribe(...channels);
  }

  psubscribe(..._channels: unknown[]): never {
    throw new NotImplementedError();
  }

  punsubscribe(..._channels: unknown[]): never {
    throw new NotImplementedError();
  }

  async watch(...keysAndBlock: unknown[]): Promise<unknown> {
    const keys = keysAndBlock.filter((k) => typeof k !== "function");
    return await this.ensureSameNode("watch", keys, async (node) => {
      const watchKey = (this._watchKey = this.keyTag(keys[0]) ?? rbObjAsString(keys[0]));
      this._releasedWatchKey = null;

      try {
        return await node.watch(...keysAndBlock);
      } catch (error) {
        const current = this._watchKey;
        this._watchKey = this._releasedWatchKey = null;
        if (current && (current !== watchKey || error instanceof ConnectionError)) {
          await this.unwatchAfterError(current);
        }
        throw error;
      }
    });
  }

  async unwatch(): Promise<unknown> {
    const key = this.transactionKey();
    if (!key) throw new CannotDistribute("unwatch");

    const result = await this.nodeFor(key).unwatch();
    this._watchKey = this._releasedWatchKey = null;
    return result;
  }

  pipelined(..._args: unknown[]): never {
    throw new CannotDistribute("pipelined");
  }

  async multi(block: Parameters<Redis["multi"]>[0]): Promise<unknown> {
    const key = this.transactionKey();
    if (!key) throw new CannotDistribute("multi");

    const node = this.nodeFor(key);
    let result: unknown;
    try {
      result = await node.multi(block);
    } catch (error) {
      try {
        await this.unwatchAfterError(key);
      } finally {
        this.releaseWatchKey(key);
      }
      throw error;
    }

    try {
      if (Array.isArray(result) && result.length === 0) await node.unwatch();
    } finally {
      this.releaseWatchKey(key);
    }
    return result;
  }

  async exec(): Promise<unknown> {
    const key = this.transactionKey();
    if (!key) throw new CannotDistribute("exec");

    const result = await this.nodeFor(key).exec();
    this._watchKey = this._releasedWatchKey = null;
    return result;
  }

  async discard(): Promise<unknown> {
    const key = this.transactionKey();
    if (!key) throw new CannotDistribute("discard");

    const result = await this.nodeFor(key).discard();
    this._watchKey = this._releasedWatchKey = null;
    return result;
  }

  script(subcommand: string, ...args: unknown[]): Promise<unknown[]> {
    return this.onEachNode("script", subcommand, ...args);
  }

  async function(subcommand: string, ...args: unknown[]): Promise<unknown> {
    for (;;) {
      const unresolved = this.nodes.find((node) => !node._client.config.isResolved());
      if (unresolved === undefined) break;
      await unresolved._client.config.serverKey;
    }
    const functionNodes = uniq(this.nodes, (node) => {
      const config = node._client.config;
      return [config.path, config.host, config.port];
    });

    if (String(subcommand).toLowerCase() === "kill") {
      let notBusy: CommandError | null = null;
      const killed: unknown[] = [];
      for (const node of functionNodes) {
        try {
          const reply = await node.function("kill");
          if (reply != null && reply !== false) killed.push(reply);
        } catch (e) {
          if (!(e instanceof CommandError && e.message.startsWith("NOTBUSY"))) throw e;

          notBusy = e;
        }
      }

      if (killed.length === 0 && notBusy) throw notBusy;

      return killed[0] ?? null;
    } else {
      const replies: unknown[] = [];
      for (const node of functionNodes) replies.push(await node.function(subcommand, ...args));
      return replies;
    }
  }

  vadd(...args: Parameters<Redis["vadd"]>): ReturnType<Redis["vadd"]> {
    return this.nodeFor(args[0]).vadd(...args);
  }

  vcard(...args: Parameters<Redis["vcard"]>): ReturnType<Redis["vcard"]> {
    return this.nodeFor(args[0]).vcard(...args);
  }

  vdim(...args: Parameters<Redis["vdim"]>): ReturnType<Redis["vdim"]> {
    return this.nodeFor(args[0]).vdim(...args);
  }

  vemb(...args: Parameters<Redis["vemb"]>): ReturnType<Redis["vemb"]> {
    return this.nodeFor(args[0]).vemb(...args);
  }

  vsetattr(...args: Parameters<Redis["vsetattr"]>): ReturnType<Redis["vsetattr"]> {
    return this.nodeFor(args[0]).vsetattr(...args);
  }

  vgetattr(...args: Parameters<Redis["vgetattr"]>): ReturnType<Redis["vgetattr"]> {
    return this.nodeFor(args[0]).vgetattr(...args);
  }

  vsim(...args: Parameters<Redis["vsim"]>): ReturnType<Redis["vsim"]> {
    return this.nodeFor(args[0]).vsim(...args);
  }

  vrem(...args: Parameters<Redis["vrem"]>): ReturnType<Redis["vrem"]> {
    return this.nodeFor(args[0]).vrem(...args);
  }

  vismember(...args: Parameters<Redis["vismember"]>): ReturnType<Redis["vismember"]> {
    return this.nodeFor(args[0]).vismember(...args);
  }

  vlinks(...args: Parameters<Redis["vlinks"]>): ReturnType<Redis["vlinks"]> {
    return this.nodeFor(args[0]).vlinks(...args);
  }

  vinfo(...args: Parameters<Redis["vinfo"]>): ReturnType<Redis["vinfo"]> {
    return this.nodeFor(args[0]).vinfo(...args);
  }

  vrandmember(...args: Parameters<Redis["vrandmember"]>): ReturnType<Redis["vrandmember"]> {
    return this.nodeFor(args[0]).vrandmember(...args);
  }

  vrange(...args: Parameters<Redis["vrange"]>): ReturnType<Redis["vrange"]> {
    return this.nodeFor(args[0]).vrange(...args);
  }

  arset(...args: Parameters<Redis["arset"]>): ReturnType<Redis["arset"]> {
    return this.nodeFor(args[0]).arset(...args);
  }

  arget(...args: Parameters<Redis["arget"]>): ReturnType<Redis["arget"]> {
    return this.nodeFor(args[0]).arget(...args);
  }

  armset(...args: Parameters<Redis["armset"]>): ReturnType<Redis["armset"]> {
    return this.nodeFor(args[0]).armset(...args);
  }

  armget(...args: Parameters<Redis["armget"]>): ReturnType<Redis["armget"]> {
    return this.nodeFor(args[0]).armget(...args);
  }

  argetrange(...args: Parameters<Redis["argetrange"]>): ReturnType<Redis["argetrange"]> {
    return this.nodeFor(args[0]).argetrange(...args);
  }

  arlen(...args: Parameters<Redis["arlen"]>): ReturnType<Redis["arlen"]> {
    return this.nodeFor(args[0]).arlen(...args);
  }

  arcount(...args: Parameters<Redis["arcount"]>): ReturnType<Redis["arcount"]> {
    return this.nodeFor(args[0]).arcount(...args);
  }

  ardel(...args: Parameters<Redis["ardel"]>): ReturnType<Redis["ardel"]> {
    return this.nodeFor(args[0]).ardel(...args);
  }

  ardelrange(...args: Parameters<Redis["ardelrange"]>): ReturnType<Redis["ardelrange"]> {
    return this.nodeFor(args[0]).ardelrange(...args);
  }

  arinsert(...args: Parameters<Redis["arinsert"]>): ReturnType<Redis["arinsert"]> {
    return this.nodeFor(args[0]).arinsert(...args);
  }

  arseek(...args: Parameters<Redis["arseek"]>): ReturnType<Redis["arseek"]> {
    return this.nodeFor(args[0]).arseek(...args);
  }

  arnext(...args: Parameters<Redis["arnext"]>): ReturnType<Redis["arnext"]> {
    return this.nodeFor(args[0]).arnext(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  arlastitems(
    key: Key,
    count: unknown,
    { rev = false, ...rest }: Parameters<Redis["arlastitems"]>[2] = {},
  ): Promise<unknown[]> {
    rbGetKwargs(rest, []);
    return this.nodeFor(key).arlastitems(key, count, { rev });
  }

  arring(...args: Parameters<Redis["arring"]>): ReturnType<Redis["arring"]> {
    return this.nodeFor(args[0]).arring(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  arscan(
    key: Key,
    start: unknown,
    stop: unknown,
    { limit = null, ...rest }: Parameters<Redis["arscan"]>[3] = {},
  ): Promise<unknown[]> {
    rbGetKwargs(rest, []);
    return this.nodeFor(key).arscan(key, start, stop, { limit });
  }

  argrep(...args: Parameters<Redis["argrep"]>): ReturnType<Redis["argrep"]> {
    return this.nodeFor(args[0]).argrep(...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  arop(
    key: Key,
    start: unknown,
    stop: unknown,
    operation: string,
    { value = null, ...rest }: Parameters<Redis["arop"]>[4] = {},
  ): Promise<unknown> {
    rbGetKwargs(rest, []);
    return this.nodeFor(key).arop(key, start, stop, operation, { value });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  arinfo(
    key: Key,
    { full = false, ...rest }: Parameters<Redis["arinfo"]>[1] = {},
  ): Promise<Record<string, unknown>> {
    rbGetKwargs(rest, []);
    return this.nodeFor(key).arinfo(key, { full });
  }

  blessGet(...args: Parameters<Redis["blessGet"]>): ReturnType<Redis["blessGet"]> {
    return this.nodeFor(args[0]).blessGet(...args);
  }

  blessSet(...args: Parameters<Redis["blessSet"]>): ReturnType<Redis["blessSet"]> {
    return this.nodeFor(args[0]).blessSet(...args);
  }

  blessClear(...args: Parameters<Redis["blessClear"]>): ReturnType<Redis["blessClear"]> {
    return this.nodeFor(args[0]).blessClear(...args);
  }

  blessScan(_cursor: unknown, _flag: string, _options: BlessScanOptions = {}): never {
    throw new NotImplementedError();
  }

  blessScanEach(
    flag: string,
    options: BlessScanOptions = {},
    block: Parameters<Redis["blessScanEach"]>[2] = null,
  ): Promise<void> | Enumerator {
    if (!block) return toEnum(this, "blessScanEach", flag, options);

    return (async () => {
      for (const node of this.nodes) await node.blessScanEach(flag, options, block);
    })();
  }

  pfadd(...args: Parameters<Redis["pfadd"]>): ReturnType<Redis["pfadd"]> {
    return this.nodeFor(args[0]).pfadd(...args);
  }

  pfcount(...keys: unknown[]): Promise<number> {
    return this.ensureSameNode("pfcount", keys.flat(1), (node) => node.pfcount(keys));
  }

  pfmerge(destKey: Key, ...sourceKey: unknown[]): Promise<boolean> {
    return this.ensureSameNode("pfmerge", [destKey, ...sourceKey], (node) =>
      node.pfmerge(destKey, ...sourceKey),
    );
  }

  /** @internal */
  protected async _eval(
    cmd: "eval" | "evalsha" | "fcall" | "fcall_ro",
    args: unknown[],
  ): Promise<unknown> {
    const script = args.shift();
    const last = args.at(-1);
    let options: { keys?: unknown[]; argv?: unknown[] } | undefined;
    if (rbObjIsKindOf(last, Hash)) {
      options = args.pop() as typeof options;
    }
    options ??= {};

    const keys = (args.shift() ?? options.keys ?? []) as unknown[];
    const argv = (args.shift() ?? options.argv ?? []) as unknown[];

    return await this.ensureSameNode(cmd, keys, (node) =>
      node[EVAL_METHODS[cmd]](script, keys, argv),
    );
  }

  eval(...args: unknown[]): Promise<unknown> {
    return this._eval("eval", args);
  }

  evalsha(...args: unknown[]): Promise<unknown> {
    return this._eval("evalsha", args);
  }

  fcall(...args: unknown[]): Promise<unknown> {
    return this._eval("fcall", args);
  }

  fcallRo(...args: unknown[]): Promise<unknown> {
    return this._eval("fcall_ro", args);
  }

  inspect(): string {
    return `#<Redis client v${VERSION} for ${this.nodes.map((node) => node.id).join(", ")}>`;
  }

  dup(): Distributed | Promise<Distributed> {
    return (this.constructor as typeof Distributed).new(this._nodeConfigs, this._defaultOptions);
  }

  /** @internal */
  protected async onEachNode(command: string, ...args: unknown[]): Promise<unknown[]> {
    const results: unknown[] = [];
    for (const node of this.nodes) results.push(await rbFSend(node, command, ...args));
    return results;
  }

  /** @internal */
  protected nodeIndexFor(key: unknown): number {
    return this.nodes.indexOf(this.nodeFor(key));
  }

  /** @internal */
  protected keyTag(key: unknown): string | null {
    const string = rbObjAsString(key);
    if (this._tag.test(string)) return this._tag.exec(string)![1];
    return null;
  }

  /** @internal */
  protected transactionKey(): string | null {
    return this._watchKey ?? this._releasedWatchKey;
  }

  /** @internal */
  protected releaseWatchKey(key: string): void {
    this._releasedWatchKey = key;
    this._watchKey = null;
  }

  /** @internal */
  protected async unwatchAfterError(key: string): Promise<unknown> {
    try {
      return await this.nodeFor(key).unwatch();
    } catch (error) {
      if (!(error instanceof BaseConnectionError)) throw error;
      return null;
    }
  }

  /** @internal */
  protected sortKeys(key: Key, options: SortOptions): unknown[] {
    const patterns = [options.by, ...[options.get ?? []].flat()]
      .filter((pattern) => pattern != null)
      .filter((pattern) => rbObjAsString(pattern).includes("*"));
    return [key, options.store, ...patterns].filter((k) => k != null);
  }

  /** @internal */
  protected ensureSameNode<T>(command: string, keys: unknown[], block: (node: Redis) => T): T {
    let all = true;

    const tags = keys.map((key) => {
      const tag = this.keyTag(key);
      if (!tag) all = false;
      return tag;
    });

    if ((all && new Set(tags).size !== 1) || (!all && uniq(keys).length !== 1)) {
      throw new CannotDistribute(command);
    }

    return block(this.nodeFor(keys[0]));
  }
}
