import { Thread } from "@blazetrails/ruby-compat/thread";
import type { FakeUDPSocket } from "./fake-udp-socket.js";

export class Statsd {
  timing(stat: string, ms: number): void {
    this.sendStats(stat, ms, "ms");
  }

  increment(stat: string): void {
    this.sendStats(stat, 1, "c");
  }

  private sendStats(stat: string, delta: number, type: string): void {
    (Thread.current().get("statsd_socket") as FakeUDPSocket).send(`${stat}:${delta}|${type}`);
  }
}
