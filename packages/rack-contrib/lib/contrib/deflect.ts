import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { Time } from "@blazetrails/date";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

export interface DeflectOptions {
  log?: { puts(message: string): unknown } | false | null;
  logFormat?: string;
  logDateFormat?: string;
  requestThreshold?: number;
  interval?: number;
  blockDuration?: number;
  whitelist?: string[];
  blacklist?: string[];
}

interface RemoteAddr {
  expires: Time;
  requests: number;
  blockExpires?: Time;
}

export class Deflect {
  readonly options: Required<DeflectOptions>;
  /** @internal */
  private _mutex: Mutex;
  /** @internal */
  private _remoteAddrMap: Map<string, RemoteAddr>;
  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp, options: DeflectOptions = {}) {
    this._mutex = new Mutex();
    this._remoteAddrMap = new Map();
    [this._app, this.options] = [
      app,
      {
        log: false,
        logFormat: "deflect(%s): %s",
        logDateFormat: "%m/%d/%Y",
        requestThreshold: 100,
        interval: 5,
        blockDuration: 900,
        whitelist: [],
        blacklist: [],
        ...options,
      },
    ];
  }

  async call(env: RackEnv): Promise<RackResponse> {
    if (await this.isDeflect(env)) return this.deflectBang();
    const [status, headers, body] = (await rbProcCall(this._app, env)) as RackResponse;
    return [status, headers, body];
  }

  deflectBang(): RackResponse {
    return [403, { "content-type": "text/html", "content-length": "0" }, []];
  }

  isDeflect(env: RackEnv): boolean | Promise<boolean> {
    const remoteAddr = env["REMOTE_ADDR"] as string;
    if (this.options.whitelist.includes(remoteAddr)) return false;
    if (this.options.blacklist.includes(remoteAddr)) return true;
    return this.sync(() => this.watch(remoteAddr));
  }

  log(message: string): unknown {
    if (!this.options.log) return null;
    return this.options.log.puts(
      format(this.options.logFormat, Time.now().strftime(this.options.logDateFormat), message),
    );
  }

  sync<T>(block: () => T): T | Promise<T> {
    return this._mutex.synchronize(block);
  }

  map(remoteAddr: string): RemoteAddr {
    let entry = this._remoteAddrMap.get(remoteAddr);
    if (entry === undefined) {
      entry = { expires: Time.now().plus(this.options.interval), requests: 0 };
      this._remoteAddrMap.set(remoteAddr, entry);
    }
    return entry;
  }

  watch(remoteAddr: string): boolean {
    this.incrementRequests(remoteAddr);
    if (this.isWatchExpired(remoteAddr) && !this.isBlocked(remoteAddr)) this.clearBang(remoteAddr);
    if (this.isBlocked(remoteAddr) && this.isBlockExpired(remoteAddr)) this.clearBang(remoteAddr);
    if (this.isWatching(remoteAddr) && this.isExceededRequestThreshold(remoteAddr))
      this.blockBang(remoteAddr);
    return this.isBlocked(remoteAddr);
  }

  blockBang(remoteAddr: string): Time | null {
    if (this.isBlocked(remoteAddr)) return null;
    this.log(`blocked ${remoteAddr}`);
    return (this.map(remoteAddr).blockExpires = Time.now().plus(this.options.blockDuration));
  }

  isBlocked(remoteAddr: string): boolean {
    return "blockExpires" in this.map(remoteAddr);
  }

  isBlockExpired(remoteAddr: string): boolean {
    const { blockExpires } = this.map(remoteAddr);
    return blockExpires !== undefined && blockExpires.compare(Time.now())! < 0;
  }

  isWatching(remoteAddr: string): boolean {
    return this._remoteAddrMap.has(remoteAddr);
  }

  clearBang(remoteAddr: string): void {
    if (!this.isWatching(remoteAddr)) return;
    if (this.isBlocked(remoteAddr)) this.log(`released ${remoteAddr}`);
    this._remoteAddrMap.delete(remoteAddr);
  }

  incrementRequests(remoteAddr: string): number {
    return (this.map(remoteAddr).requests += 1);
  }

  isExceededRequestThreshold(remoteAddr: string): boolean {
    return this.map(remoteAddr).requests > this.options.requestThreshold;
  }

  isWatchExpired(remoteAddr: string): boolean {
    return this.map(remoteAddr).expires.compare(Time.now())! <= 0;
  }
}

Rack.Deflect = Deflect;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Deflect?: typeof Deflect;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Deflect, null, "Rack::Deflect"]]);
