/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
import { subscribe, type AsyncSubscription, type Event } from "@parcel/watcher";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { type Extended, include, type Included } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";

import { Config as EventConfig } from "./event/config.js";
import { Loop } from "./event/loop.js";
import { Queue } from "./event/queue.js";
import { QueueOptimizer } from "./queue-optimizer.js";
import { Silencer } from "./silencer.js";
import { ClassMethods, FSM } from "./fsm.js";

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

export interface Listener extends Included<typeof FSM> {
  readonly state: string;
}

export class Listener {
  private _dirs: string[];
  private _options: ListenerOptions;
  private _subscriptions: AsyncSubscription[] = [];
  private _queue: Queue;
  private _silencer: Silencer;
  private _silencerController: InstanceType<typeof Silencer.Controller>;
  /** @internal */
  _processor: Loop;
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

    this._processor = new Loop(pconfig);

    this.initializeFsm();
  }

  async start(): Promise<void> {
    switch (this.state) {
      case ":initializing":
        await this._transition(":backendStarted");
        await this._transition(":processingEvents");
        break;
      case ":paused":
        await this._transition(":processingEvents");
        break;
      default:
        throw new ArgumentError(`cannot start from state ${rbInspect(this.state)}`);
    }
  }

  async stop(): Promise<void> {
    await this._transition(":stopped");
  }

  async pause(): Promise<void> {
    await this._transition(":paused");
  }

  isProcessing(): boolean {
    return this.state === ":processingEvents";
  }

  isPaused(): boolean {
    return this.state === ":paused";
  }

  isStopped(): boolean {
    return this.state === ":stopped";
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
    if (this.state === ":stopped") return;
    events.forEach((event, i) => {
      const relativePath = event.path.slice(root.length + 1);
      const type = types[i] ? "dir" : "file";
      if (this._silencer.isSilenced(relativePath, type)) return;
      this._queue.append([type, ACTIONS[event.type], root, relativePath, null]);
    });
  }

  static {
    include(this, FSM);
    const ListenerFSM = this as typeof Listener & Extended<typeof ClassMethods>;

    ListenerFSM.startState(":initializing");

    ListenerFSM.state(":initializing", { to: [":backendStarted", ":stopped"] });

    ListenerFSM.state(
      ":backendStarted",
      { to: [":processingEvents", ":stopped"] },
      async function (this: Listener) {
        await this._startBackend();
      },
    );

    ListenerFSM.state(
      ":processingEvents",
      { to: [":paused", ":stopped"] },
      async function (this: Listener) {
        await this._processor.start();
      },
    );

    ListenerFSM.state(
      ":paused",
      { to: [":processingEvents", ":stopped"] },
      function (this: Listener) {
        this._processor.pause();
      },
    );

    ListenerFSM.state(":stopped", { to: [":backendStarted"] }, async function (this: Listener) {
      await this._stopBackend();
      await this._processor.stop();
    });
  }
}
