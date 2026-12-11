import { type Extended } from "@blazetrails/ruby-compat/include";
import type { ClassMethods } from "../fsm.js";
import type { Queue as ThreadQueue } from "@blazetrails/ruby-compat/queue";
import { block } from "@blazetrails/ruby-compat/hash";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

import { Listener } from "../listener.js";
import { logger } from "../logger.js";
import { MonotonicTime } from "../monotonic-time.js";
import { Thread } from "../thread.js";
import type { Config } from "./config.js";
import type { QueueEvent } from "./queue.js";

class Stopped extends RuntimeError {}

export class Processor {
  static Stopped = Stopped;

  /** @internal */
  private readonly config: Config;
  private _listener: Listener;
  private _reasons: ThreadQueue<string>;
  private _latency = 0;
  private __rememberTimeOfFirstUnprocessedEvent: number | null = null;

  constructor(config: Config, reasons: ThreadQueue<string>) {
    this.config = config;
    this._listener = config.listener;
    this._reasons = reasons;
    this._resetNoUnprocessedEvents();
  }

  async loopFor(latency: number): Promise<void> {
    this._latency = latency;

    try {
      for (;;) {
        const event = await this._waitUntilEvents();
        await this._checkStopped();
        await this._waitUntilEventsCalmDown();
        await this._waitUntilNoLongerPaused();
        await this._processChanges(event!);
      }
    } catch (e) {
      if (!(e instanceof Stopped)) throw e;
      logger().debug("Processing stopped");
    }
  }

  /** @internal */
  private async _waitUntilEventsCalmDown(): Promise<void> {
    for (;;) {
      const now = MonotonicTime.now();

      const diff = this._deadline() - now;
      if (diff <= 0) break;

      await this._sleep(diff);
    }
  }

  /** @internal */
  private async _waitUntilNoLongerPaused(): Promise<void> {
    await this._listener.waitForState(
      ...Object.keys((Listener as typeof Listener & Extended<typeof ClassMethods>).states()).filter(
        (s) => s !== ":paused",
      ),
    );
  }

  /** @internal */
  private async _checkStopped(): Promise<void> {
    if (this._listener.isStopped()) {
      await this._flushWakeupReasons();
      throw new Stopped();
    }
  }

  /** @internal */
  private async _sleep(seconds: number): Promise<void> {
    await this._checkStopped();
    await this.config.sleep(seconds);
    await this._checkStopped();

    await this._flushWakeupReasons((reason) => {
      if (reason === "event" && !this._listener.isPaused()) {
        this._rememberTimeOfFirstUnprocessedEvent();
      }
    });
  }

  /** @internal */
  private _rememberTimeOfFirstUnprocessedEvent(): number {
    return (this.__rememberTimeOfFirstUnprocessedEvent ??= MonotonicTime.now());
  }

  /** @internal */
  private _resetNoUnprocessedEvents(): void {
    this.__rememberTimeOfFirstUnprocessedEvent = null;
  }

  /** @internal */
  private _deadline(): number {
    return this.__rememberTimeOfFirstUnprocessedEvent! + this._latency;
  }

  /** @internal */
  private async _waitUntilEvents(): Promise<QueueEvent | null> {
    const event = await this.config.eventQueue.pop();
    this.__rememberTimeOfFirstUnprocessedEvent ??= MonotonicTime.now();
    return event;
  }

  /** @internal */
  private async _flushWakeupReasons(block?: (reason: string) => void): Promise<void> {
    while (!this._reasons.isEmpty()) {
      const reason = (await this._reasons.pop()) as string;
      block?.(reason);
    }
  }

  /** @internal */
  async _processChanges(event: QueueEvent): Promise<void> {
    this._resetNoUnprocessedEvents();

    const changes = [event];
    while (!this.config.eventQueue.isEmpty()) changes.push((await this.config.eventQueue.pop())!);

    if (!this.config.isCallable()) return;

    const hash = await this.config.optimizeChanges(changes);
    const result: [string[], string[], string[]] = [hash.modified, hash.added, hash.removed];
    if (result.every((a) => a.length === 0)) return;

    const blockStart = MonotonicTime.now();
    let exceptionNote: string | null = " (exception)";
    await Thread.rescueAndLog(
      "_process_changes",
      block(async () => {
        await this.config.call(...result);
        exceptionNote = null;
      }),
    );
    logger().debug(`Callback${exceptionNote ?? ""} took ${MonotonicTime.now() - blockStart} sec`);
  }
}
