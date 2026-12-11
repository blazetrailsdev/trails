/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Queue as ThreadQueue } from "@blazetrails/ruby-compat/queue";
import type { Thread } from "@blazetrails/ruby-compat/thread";

import { Error as ListenError } from "../error.js";
import { ClassMethods, FSM } from "../fsm.js";
import { logger } from "../logger.js";
import { Thread as ListenThread } from "../thread.js";
import type { Config } from "./config.js";
import { Processor } from "./processor.js";

export interface Loop extends Included<typeof FSM> {
  readonly state: string;
}

export class Loop {
  static Error = ListenError;
  static NotStarted = ListenError.NotStarted;

  static MAX_STARTUP_SECONDS = 5.0;

  declare static startState: typeof ClassMethods.startState;
  declare static states: typeof ClassMethods.states;
  declare static state: typeof ClassMethods.state;

  private _config: Config;
  private _waitThread: Thread | null;
  private _reasons: ThreadQueue<string>;

  constructor(config: Config) {
    this._config = config;
    this._waitThread = null;
    this._reasons = new ThreadQueue();
    this.initializeFsm();
  }

  wakeupOnEvent(): void {
    if (this.isStarted() && this._waitThread?.isAlive()) {
      this._wakeup("event");
    }
  }

  isStarted(): boolean {
    return this.state === ":started";
  }

  async start(): Promise<void> {
    if (this.state !== ":preStart") return;

    await this._transitionBang(":starting");

    this._waitThread = ListenThread.new("wait_thread", () => this._processChanges());

    logger().debug("Waiting for processing to start...");

    if (!(await this.waitForState(":started", { timeout: Loop.MAX_STARTUP_SECONDS }))) {
      throw new ListenError.NotStarted(
        `thread didn't start in ${rbInspect(new Number(Loop.MAX_STARTUP_SECONDS))} seconds (in state: ${rbInspect(this.state)})`,
      );
    }

    logger().debug("Processing started.");
  }

  pause(): void {}

  async stop(): Promise<void> {
    await this._transitionBang(":stopped");

    await this._waitThread?.join();
    this._waitThread = null;
  }

  isStopped(): boolean {
    return this.state === ":stopped";
  }

  /** @internal */
  private async _processChanges(): Promise<unknown> {
    const processor = new Processor(this._config, this._reasons);

    await this._transitionBang(":started");

    return processor.loopFor(this._config.minDelayBetweenEvents);
  }

  /** @internal */
  private _wakeup(reason: string): void {
    this._reasons.push(reason);
    this._waitThread!.wakeup();
  }
}
include(Loop, FSM);

Loop.startState(":preStart");
Loop.state(":preStart");
Loop.state(":starting");
Loop.state(":started");
Loop.state(":stopped");
