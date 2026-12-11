import { subscribe, type AsyncSubscription, type Event } from "@parcel/watcher";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";

import { Config as EventConfig } from "./event/config.js";
import { Processor } from "./event/processor.js";
import { Queue } from "./event/queue.js";
import { QueueOptimizer } from "./queue-optimizer.js";
import { Silencer } from "./silencer.js";

/** @noRailsEquivalent PERMANENT */
export interface ListenerOptions {
  debug?: boolean;
  waitForDelay?: number | null;
  relative?: boolean;
  forcePolling?: boolean;
  pollingFallbackMessage?: string | null;
  ignore?: RegExp | RegExp[];
  ignoreBang?: RegExp | RegExp[];
  only?: RegExp | RegExp[];
}

/** @noRailsEquivalent PERMANENT */
export type ListenerBlock = (modified: string[], added: string[], removed: string[]) => unknown;

type State = "initializing" | "backendStarted" | "processingEvents" | "paused" | "stopped";

const STATES: Record<State, State[]> = {
  initializing: ["backendStarted", "stopped"],
  backendStarted: ["processingEvents", "stopped"],
  processingEvents: ["paused", "stopped"],
  paused: ["processingEvents", "stopped"],
  stopped: ["backendStarted"],
};

const DEFAULTS: ListenerOptions = {
  debug: false,
  waitForDelay: null,
  relative: false,
  forcePolling: false,
  pollingFallbackMessage: null,
};

const WAIT_FOR_DELAY = 0.1;

const ACTIONS: Record<Event["type"], string> = {
  update: "modified",
  create: "added",
  delete: "removed",
};

export class Listener {
  private _dirs: string[];
  private _options: ListenerOptions;
  /** @internal */
  _state: State = "initializing";
  private _subscriptions: AsyncSubscription[] = [];
  private _queue: Queue;
  private _silencer: Silencer;
  private _silencerController: InstanceType<typeof Silencer.Controller>;
  private _processor: Processor;
  private _timer: ReturnType<typeof setTimeout> | null = null;
  private _queueThread: Thread | null = null;

  /** @missingRailsArgs new — PERMANENT */
  constructor(...dirs: (string | ListenerOptions | ListenerBlock)[]) {
    const block = rbBlockGivenP(dirs.at(-1)) ? (dirs.pop() as ListenerBlock) : null;
    const last = dirs.at(-1);
    const options = last != null && typeof last === "object" ? (dirs.pop() as ListenerOptions) : {};

    this._options = { ...DEFAULTS, ...options };
    this._dirs = dirs as string[];

    this._queue = new Queue(new Queue.Config(this._options.relative === true));

    this._silencer = new Silencer();
    const rules = this._options;
    this._silencerController = new Silencer.Controller(this._silencer, rules);

    const optimizerConfig = new QueueOptimizer.Config(null, this._silencer);

    const pconfig = new EventConfig(
      this,
      this._queue,
      new QueueOptimizer(optimizerConfig),
      this._options.waitForDelay ?? WAIT_FOR_DELAY,
      block,
    );

    this._processor = new Processor(pconfig);
  }

  async start(): Promise<void> {
    switch (this._state) {
      case "initializing":
        await this._transition("backendStarted");
        await this._transition("processingEvents");
        break;
      case "paused":
        await this._transition("processingEvents");
        break;
      default:
        throw new ArgumentError(`cannot start from state ${rbInspect(`:${this._state}`)}`);
    }
  }

  async stop(): Promise<void> {
    await this._transition("stopped");
  }

  async pause(): Promise<void> {
    await this._transition("paused");
  }

  isProcessing(): boolean {
    return this._state === "processingEvents";
  }

  isPaused(): boolean {
    return this._state === "paused";
  }

  isStopped(): boolean {
    return this._state === "stopped";
  }

  ignore(regexps: RegExp | RegExp[]): void {
    this._silencerController.appendIgnores(regexps);
  }

  ignoreBang(regexps: RegExp | RegExp[]): void {
    this._silencerController.replaceWithBangIgnores(regexps);
  }

  only(regexps: RegExp | RegExp[]): void {
    this._silencerController.replaceWithOnly(regexps);
  }

  /** @internal */
  async _transition(newState: State): Promise<void> {
    if (this._state === newState) return;
    if (!STATES[this._state].includes(newState)) {
      const valid = STATES[this._state].join(", ");
      throw new ArgumentError(
        `Listener can't change state from '${this._state}' to '${newState}', only to: ${valid}`,
      );
    }
    this._state = newState;
    switch (newState) {
      case "backendStarted":
        await this._startBackend();
        break;
      case "processingEvents":
        if (!this._queue.isEmpty()) this._scheduleProcessChanges();
        break;
      case "stopped":
        await this._stopBackend();
        if (this._timer != null) clearTimeout(this._timer);
        this._timer = null;
        break;
    }
  }

  private async _startBackend(): Promise<void> {
    for (const dir of this._dirs) {
      const root = await File.realpathAsync(dir);
      const subscription = await subscribe(root, (err, events) => {
        if (err != null) {
          new Thread(() => {
            throw err;
          });
          return;
        }
        const previous = this._queueThread;
        this._queueThread = new Thread(async () => {
          await previous?.join();
          await this._queueChanges(root, events);
        });
      });
      this._subscriptions.push(subscription);
    }
  }

  private async _stopBackend(): Promise<void> {
    const subscriptions = this._subscriptions;
    this._subscriptions = [];
    await Promise.all(subscriptions.map((s) => s.unsubscribe()));
    this._queue.close();
  }

  private async _queueChanges(root: string, events: Event[]): Promise<void> {
    const types = await Promise.all(events.map((event) => File.isDirectoryAsync(event.path)));
    if (this._state === "stopped") return;
    events.forEach((event, i) => {
      const relativePath = event.path.slice(root.length + 1);
      const type = types[i] ? "dir" : "file";
      if (this._silencer.isSilenced(relativePath, type)) return;
      this._queue.append([type, ACTIONS[event.type], root, relativePath, null]);
    });
    if (this._state === "processingEvents") this._scheduleProcessChanges();
  }

  private _scheduleProcessChanges(): void {
    if (this._timer != null || this._queue.isEmpty()) return;
    const latency = this._processor.config.minDelayBetweenEvents;
    this._timer = setTimeout(() => {
      if (this._state !== "processingEvents") {
        this._timer = null;
        return;
      }
      new Thread(async () => {
        try {
          const event = await this._queue.pop();
          if (event != null) await this._processor._processChanges(event);
        } finally {
          this._timer = null;
          if (this._state === "processingEvents") this._scheduleProcessChanges();
        }
      });
    }, latency * 1000);
  }
}
