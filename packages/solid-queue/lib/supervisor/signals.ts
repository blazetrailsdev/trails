import { Concern, extend } from "@blazetrails/activesupport";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { classModule } from "@blazetrails/ruby-compat/include";
import { Process } from "@blazetrails/ruby-compat/process";
import { onSignal } from "@blazetrails/ruby-compat/process-adapter";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { SolidQueue } from "../solid-queue.js";
import type { ClassMethods as CallbacksClassMethods } from "../processes/callbacks.js";

type Signal = "QUIT" | "INT" | "TERM" | "KILL";

interface Supervisee {
  stop(): Promise<void>;
  _thread?: { kill(): unknown };
}

interface SignalsHost {
  _signalQueue?: Signal[];
  _signalHandlers?: (() => void)[];
  processInstances: { [pid: string]: Supervisee };
  isStandalone(): unknown;
  signalQueue(): Signal[];
  interrupt(): Promise<void>;
  stop(): Promise<void>;
  terminateGracefully(): Promise<void>;
  terminateImmediately(): Promise<void>;
  handleSignal(signal: Signal): Promise<void>;
  signalProcess(pid: string, signal: Signal): void;
  handleThreadError(error: unknown): void | Promise<void>;
}

const SIGNALS: Signal[] = ["QUIT", "INT", "TERM"];

export class Signals {
  static readonly [classModule] = true;

  /** @internal */
  registerSignalHandlers(this: SignalsHost): void {
    this._signalHandlers = SIGNALS.map((signal) =>
      onSignal(`SIG${signal}`, () => {
        this.signalQueue().push(signal);
        new Thread(() => this.interrupt());
      }),
    );
  }

  /** @internal */
  restoreDefaultSignalHandlers(this: SignalsHost): void {
    for (const restore of this._signalHandlers ?? []) restore();
  }

  /** @internal */
  async processSignalQueue(this: SignalsHost): Promise<void> {
    if (!this.isStandalone()) return;

    let signal: Signal | undefined;
    while ((signal = this.signalQueue().shift())) {
      await this.handleSignal(signal);
    }
  }

  /** @internal */
  async handleSignal(this: SignalsHost, signal: Signal): Promise<void> {
    switch (signal) {
      case "TERM":
      case "INT":
        await this.stop();
        await this.terminateGracefully();
        break;
      case "QUIT":
        await this.stop();
        await this.terminateImmediately();
        break;
      default:
        SolidQueue.instrument("unhandled_signal_error", { signal: signal });
    }
  }

  /** @internal */
  signalProcesses(this: SignalsHost, pids: string[], signal: Signal): void {
    for (const pid of pids) {
      this.signalProcess(pid, signal);
    }
  }

  /** @internal */
  signalProcess(this: SignalsHost, pid: string, signal: Signal): void {
    try {
      Process.kill(signal, Number(pid));
    } catch (error) {
      if (!(error instanceof Errno.ESRCH)) throw error;
    }
  }

  /** @internal */
  signalQueue(this: SignalsHost): Signal[] {
    return (this._signalQueue ??= []);
  }
}
extend(Signals, Concern);
(
  Signals as unknown as {
    included(base: null, block: (this: CallbacksClassMethods) => void): void;
  }
).included(null, function () {
  this.beforeBoot(":registerSignalHandlers", { if: ":isStandalone" });
  this.afterShutdown(":restoreDefaultSignalHandlers", { if: ":isStandalone" });
});
