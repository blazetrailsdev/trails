import memjs from "memjs";
import { Dalli, RingError } from "./dalli.js";
import { Base, type MemjsClient } from "./protocol/base.js";

export class Ring {
  static readonly POINTS_PER_SERVER = 160;

  servers: Base[];
  /** @internal */
  private _failover: boolean;
  /** @internal */
  private _client: MemjsClient;

  /** @missingRailsCall build_continuum — CONVERGEABLE port-dalli-protocol-layer-and-drop-memjs */
  constructor(serversArg: string[], options: { [key: string]: unknown }) {
    this._failover = options.failover !== false;
    this._client = memjs.Client.create(
      serversArg.map((s) => s.replace(/^memcached:\/\//, "")).join(","),
      {
        failover: this._failover,
        retries: 2,
        timeout: options.socketTimeout ?? 1,
        conntimeout: options.connectTimeout ?? options.socketTimeout ?? 1,
        logger: { log: (...args: unknown[]) => Dalli.logger().debug(args.join(" ")) },
      },
    ) as MemjsClient;
    this.servers = this._client.servers.map((s) => new Base(this._client, s, options));
  }

  isFailover(): boolean {
    return this._failover;
  }

  serverForKey(key: string, aliveCache: Map<Base, boolean> | null = null): Base {
    const serv = this._client.server(key);
    const server = serv && this.servers.find((s) => s.server === serv);
    if (server && this.isServerAlive(server, aliveCache)) return server;

    throw new RingError("No server available");
  }

  keysGroupedByServer(keyArr: string[]): Map<Base | null, string[]> {
    const aliveCache = new Map<Base, boolean>();
    const grouped = new Map<Base | null, string[]>();
    for (const key of keyArr) {
      let server: Base | null;
      try {
        server = this.serverForKey(key, aliveCache);
      } catch (error) {
        if (!(error instanceof RingError)) throw error;
        Dalli.logger().debug(`unable to get key ${key}`);
        server = null;
      }
      grouped.set(server, [...(grouped.get(server) ?? []), key]);
    }
    return grouped;
  }

  /** @internal */
  private isServerAlive(server: Base, aliveCache: Map<Base, boolean> | null): boolean {
    if (aliveCache === null) return server.isAlive();
    if (!aliveCache.has(server)) aliveCache.set(server, server.isAlive());
    return aliveCache.get(server)!;
  }

  close(): void {
    for (const s of this.servers) s.close();
  }
}
