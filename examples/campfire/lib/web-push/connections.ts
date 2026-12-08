import {
  ArgumentError,
  IOError,
  OpenSSL,
  Process,
  StandardError,
  SystemCallError,
  extend,
  rbCallSuper,
} from "@blazetrails/ruby-compat";
import type { HTTP } from "@blazetrails/ruby-compat/net/http";

type Http = HTTP & { stage?: "checking" | "connecting" | "sent" };
type Address = string;

class ConnectionLost extends StandardError {}
class StaleConnection extends StandardError {}

/**
 * Where a request failed. Before writing it, Net::HTTP checks an idle connection (`checking`) and
 * connects again if the push service closed it (`connecting`); then it writes (`sent`). Only a failed
 * check means a dead idle connection that a new one can replace without sending the push twice.
 */
const Stages = {
  async beginTransport(this: Http, ...args: unknown[]): Promise<unknown> {
    this.stage = "checking";
    const result = await rbCallSuper(this, Stages.beginTransport, ...args);
    this.stage = "sent";
    return result;
  },

  async connect(this: Http, ...args: unknown[]): Promise<unknown> {
    if (this.stage === "checking") this.stage = "connecting";
    return await rbCallSuper(this, Stages.connect, ...args);
  },
};

/**
 * Keeps TLS connections to push services open between deliveries, so a push doesn't pay for a new
 * TCP and TLS handshake every time. Each connection is pinned to the address Push::Subscription
 * resolved and guarded for the delivery that opened it, and is handed out again only to a delivery
 * whose own resolution, just made, returned that same address for the same host.
 */
export class Connections {
  static ConnectionLost = ConnectionLost;
  static StaleConnection = StaleConnection;
  static Stages = Stages;

  private keepAliveTimeout: number;
  private maxIdle: number;
  private idle = new Map<Address, [Http, number][]>();
  private pid: number;
  private shutDown = false;

  constructor({
    keepAliveTimeout = 30,
    maxIdle = 150,
  }: { keepAliveTimeout?: number; maxIdle?: number } = {}) {
    this.keepAliveTimeout = keepAliveTimeout;
    this.maxIdle = maxIdle;
    this.pid = Process.pid;
  }

  async request(http: Http, request: unknown): Promise<unknown> {
    if (!(http.ipaddr && !(await http.isProxy()) && http.isUseSsl() && !http.isStarted())) {
      throw new ArgumentError("Only new, direct TLS connections pinned to an address are pooled");
    }
    const address = JSON.stringify([http.address, http.port, http.ipaddr]);

    const idle = this.checkout(address);
    if (idle) {
      try {
        const response = await this.sendOver(idle, request, { reused: true });
        this.checkin(address, idle);
        return response;
      } catch (error) {
        if (!(error instanceof StaleConnection)) throw error;
      }
    }

    extend(http, Stages);
    http.keepAliveTimeout = this.keepAliveTimeout;
    await http.start();
    const response = await this.sendOver(http, request, { reused: false });
    this.checkin(address, http);
    return response;
  }

  shutdown(): void {
    this.forgetAfterFork();
    this.shutDown = true;
    for (const connections of this.idle.values()) {
      for (const [http] of connections) this.close(http);
    }
    this.idle.clear();
  }

  private async sendOver(
    http: Http,
    request: unknown,
    { reused }: { reused: boolean },
  ): Promise<unknown> {
    try {
      return await http.request(request as never);
    } catch (error) {
      if (
        !(
          error instanceof IOError ||
          error instanceof SystemCallError ||
          error instanceof OpenSSL.SSL.SSLError
        )
      ) {
        throw error;
      }
      this.close(http);
      if (reused && http.stage === "checking") throw new StaleConnection();
      if (http.stage === "sent") {
        throw new ConnectionLost(
          `${(error as Error).constructor.name}: ${(error as Error).message}`,
        );
      }
      throw error;
    }
  }

  private checkout(address: Address): Http | undefined {
    this.forgetAfterFork();
    this.closeExpired();
    return this.idle.get(address)?.pop()?.[0];
  }

  private checkin(address: Address, http: Http): void {
    this.closeExpired();
    const idleCount = [...this.idle.values()].reduce(
      (sum, connections) => sum + connections.length,
      0,
    );
    if (this.shutDown || idleCount >= this.maxIdle) {
      this.close(http);
    } else {
      if (!this.idle.has(address)) this.idle.set(address, []);
      this.idle.get(address)!.push([http, this.now()]);
    }
  }

  private forgetAfterFork(): void {
    if (this.pid !== Process.pid) {
      this.idle = new Map();
      this.pid = Process.pid;
    }
  }

  private closeExpired(): void {
    for (const [address, connections] of this.idle) {
      const kept = connections.filter(([http, idleSince]) => {
        const expired = this.now() - idleSince > this.keepAliveTimeout;
        if (expired) this.close(http);
        return !expired;
      });
      if (kept.length === 0) this.idle.delete(address);
      else this.idle.set(address, kept);
    }
  }

  private close(http: Http): void {
    try {
      if (http.isStarted()) http.finish();
    } catch (error) {
      if (
        !(
          error instanceof IOError ||
          error instanceof SystemCallError ||
          error instanceof OpenSSL.SSL.SSLError
        )
      ) {
        throw error;
      }
    }
  }

  private now(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC);
  }
}
