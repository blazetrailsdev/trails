import { Digest } from "@blazetrails/ruby-compat/digest";
import { forkOwner } from "@blazetrails/ruby-compat/monitor";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { Dalli, NetworkError, RingError } from "./dalli.js";
import { Base } from "./protocol/base.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { Threadsafe } from "./options.js";
import type { ClientOptions } from "./client.js";

export class Entry {
  readonly value: number;
  readonly server: Base;

  constructor(val: number, srv: Base) {
    this.value = val;
    this.server = srv;
  }
}

export class Ring {
  static readonly POINTS_PER_SERVER = 160;

  static Entry = Entry;

  servers: Base[];
  /** @internal */
  private _continuum: Entry[] | null = null;
  /** @internal */
  private _continuumValues: number[] | null = null;
  /** @internal */
  private _bucketShift = 0;
  /** @internal */
  private _bucketFirst: number[] = [];
  /** @internal */
  private _failover: boolean;

  constructor(serversArg: string[], options: ClientOptions & { deadlineKey?: string }) {
    this.servers = serversArg.map((s) => new Base(s, options));
    this.continuum = this.servers.length > 1 ? this.buildContinuum(this.servers) : null;

    if (options.threadsafe !== false) this.threadsafeBang();

    this._failover = options.failover !== false;
  }

  isFailover(): boolean {
    return this._failover;
  }

  get continuum(): Entry[] | null {
    return this._continuum;
  }

  set continuum(entries: Entry[] | null) {
    this._continuum = entries;
    this._continuumValues = entries?.map((e) => e.value) ?? null;
    this.buildBuckets();
  }

  async serverForKey(key: string, aliveCache: Map<Base, boolean> | null = null): Promise<Base> {
    let server: Base | null = null;
    let first: Base | undefined;
    if (this._continuum) {
      server = await this.serverFromContinuum(key, aliveCache);
    } else if ((first = this.servers[0]) && (await this.isServerAlive(first, aliveCache))) {
      server = first;
    }
    if (server) return server;

    throw new RingError("No server available");
  }

  async serverFromContinuum(
    key: string,
    aliveCache: Map<Base, boolean> | null = null,
  ): Promise<Base | null> {
    let server = this.serverForHashKey(this.hashFor(key));
    if (await this.isServerAlive(server, aliveCache)) return server;
    if (!this._failover) return null;

    for (let attempt = 0; attempt < 19; attempt++) {
      server = this.serverForHashKey(this.hashFor(`${attempt}${key}`));
      if (await this.isServerAlive(server, aliveCache)) return server;
    }
    return null;
  }

  async keysGroupedByServer(keyArr: string[]): Promise<Map<Base | null, string[]>> {
    const aliveCache = new Map<Base, boolean>();
    const grouped = new Map<Base | null, string[]>();
    for (const key of keyArr) {
      let server: Base | null;
      try {
        server = await this.serverForKey(key, aliveCache);
      } catch (error) {
        if (!(error instanceof RingError)) throw error;
        Dalli.logger().debug(`unable to get key ${key}`);
        server = null;
      }
      grouped.set(server, [...(grouped.get(server) ?? []), key]);
    }
    return grouped;
  }

  /** @inventedArm forkOwner — PERMANENT */
  async lock<T>(block: () => T | Promise<T>): Promise<T> {
    return await forkOwner(async () => {
      for (const s of this.servers) await s.lockBang();
      try {
        return await block();
      } finally {
        for (const s of this.servers) s.unlockBang();
      }
    });
  }

  async pipelineConsumeAndIgnoreResponses(): Promise<void> {
    for (const s of this.servers) {
      try {
        if (!s.isQuietResponsesPending()) continue;

        await s.request("noop");
      } catch (e) {
        if (!(e instanceof NetworkError)) throw e;
      }
    }
  }

  get socketTimeout(): number {
    return this.servers[0].socketTimeout;
  }

  async close(): Promise<void> {
    for (const s of this.servers) await s.close();
  }

  /** @internal */
  private threadsafeBang(): void {
    for (const s of this.servers) extend(s, Threadsafe);
  }

  /** @internal */
  private hashFor(key: string): number {
    return Zlib.crc32(key);
  }

  /** @internal */
  private async isServerAlive(
    server: Base,
    aliveCache: Map<Base, boolean> | null,
  ): Promise<boolean> {
    if (!aliveCache) return await server.isAlive();

    const alive = aliveCache.get(server);
    if (alive === undefined) {
      const value = await server.isAlive();
      aliveCache.set(server, value);
      return value;
    }
    return alive;
  }

  /** @internal */
  private entryCountFor(server: Base, totalServers: number, totalWeight: number): number {
    return Math.floor((totalServers * Ring.POINTS_PER_SERVER * server.weight) / totalWeight);
  }

  /** @internal */
  private buildBuckets(): void {
    if (!this._continuumValues) return;

    const bits = Math.max(this._continuumValues.length.toString(2).length, 1);
    this._bucketShift = 32 - bits;
    this._bucketFirst = new Array<number>(1 << bits);
    let idx = 0;
    const size = this._continuumValues.length;
    for (let bucket = 0; bucket < this._bucketFirst.length; bucket++) {
      const floor = bucket * 2 ** this._bucketShift;
      while (idx < size && this._continuumValues[idx] < floor) idx += 1;
      this._bucketFirst[bucket] = idx;
    }
  }

  /** @internal */
  private serverForHashKey(hashKey: number): Base {
    let idx = this._bucketFirst[Math.floor(hashKey / 2 ** this._bucketShift)];
    const values = this._continuumValues!;
    const size = values.length;
    while (idx < size && values[idx] <= hashKey) idx += 1;
    return this._continuum!.at(idx - 1)!.server;
  }

  /** @internal */
  private buildContinuum(servers: Base[]): Entry[] {
    const continuum: Entry[] = [];
    const totalWeight = servers.reduce((memo, srv) => memo + srv.weight, 0);
    for (const server of servers) {
      const count = this.entryCountFor(server, servers.length, totalWeight);
      for (let idx = 0; idx < count; idx++) {
        const hash = Digest.SHA1.hexdigest(`${server.name}:${idx}`);
        const value = Number.parseInt(hash.slice(0, 8), 16);
        continuum.push(new Entry(value, server));
      }
    }
    return continuum.sort((a, b) => a.value - b.value);
  }
}
