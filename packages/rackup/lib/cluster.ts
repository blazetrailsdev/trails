import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { IO, type PipeIO, STDERR } from "@blazetrails/ruby-compat/io";
import { rbClusterFork, rbForkPayload } from "@blazetrails/ruby-compat/kernel-fork";
import { Process } from "@blazetrails/ruby-compat/process";
import { stdout, trap } from "@blazetrails/ruby-compat/process-adapter";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { DEFAULTS, DSL } from "./dsl.js";
import { Events, LogWriter, PluginLoader, Plugins } from "./plugin.js";

/** @noRailsEquivalent PERMANENT */
export interface ClusterOptions {
  /** @noRailsEquivalent PERMANENT */
  workers?: number;
  /** @noRailsEquivalent PERMANENT */
  pidfile?: string | null;
  /** @noRailsEquivalent PERMANENT */
  plugins?: string[];
  /** @noRailsEquivalent PERMANENT */
  configFiles?: string[];
  /** @noRailsEquivalent PERMANENT */
  rackup?: { [key: string]: unknown };
  /** @noRailsEquivalent PERMANENT */
  workerCheckInterval?: number;
  /** @noRailsEquivalent PERMANENT */
  workerTimeout?: number;
  /** @noRailsEquivalent PERMANENT */
  workerBootTimeout?: number;
  /** @noRailsEquivalent PERMANENT */
  [key: string]: unknown;
}

interface Worker {
  index: number;
  pid: number;
  stopping: boolean;
  booted: boolean;
  lastCheckin: number;
  timedOut: boolean;
  listening: Promise<boolean>;
  exited: Promise<void>;
}

/** @noRailsEquivalent PERMANENT */
export class Cluster {
  /** @noRailsEquivalent PERMANENT */
  static workerIndex(): number | null {
    const payload = rbForkPayload() as { rackupClusterWorker?: number } | null;
    return payload?.rackupClusterWorker ?? null;
  }

  /** @noRailsEquivalent PERMANENT */
  readonly entry: string;
  /** @noRailsEquivalent PERMANENT */
  readonly options: ClusterOptions;
  /** @noRailsEquivalent PERMANENT */
  readonly workers: (Worker | null)[] = [];
  /** @noRailsEquivalent PERMANENT */
  stopping = false;
  /** @noRailsEquivalent PERMANENT */
  events = new Events();
  /** @noRailsEquivalent PERMANENT */
  readonly logWriter = new LogWriter();
  #background: Thread[] = [];
  #restarting: Promise<void> | null = null;
  #stopped: Promise<void> | null = null;
  #nextCheck = 0;
  #read!: PipeIO;
  #write!: PipeIO;

  /** @noRailsEquivalent PERMANENT */
  constructor(entry: string, options: ClusterOptions = {}) {
    this.entry = entry;
    this.options = options;
  }

  /** @noRailsEquivalent PERMANENT */
  async run(): Promise<void> {
    if (this.options.pidfile != null) await File.writeAsync(this.options.pidfile, `${Process.pid}`);
    const count = this.options.workers ?? 0;
    stdout.write(`* Cluster master PID: ${Process.pid}\n* Workers: ${count}\n`);
    const stopped = new Promise<void>((resolve) => (this.#onStopped = resolve));
    [this.#read, this.#write] = IO.pipe();
    await this.boot();
    const monitor = new Thread(async () => {
      while (!this.stopping) {
        this.checkWorkers();
        const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
        if ((await this.#read.waitReadable(Math.max(0, this.#nextCheck - now))) == null) continue;
        const result = await this.#read.getsAsync();
        if (result == null) return;
        const req = result[0];
        const pid = Number.parseInt(result.slice(1), 10);
        const w = this.workers.find((x) => x?.pid === pid);
        if (w == null) continue;
        if (req === "p") w.lastCheckin = Process.clockGettime(Process.CLOCK_MONOTONIC);
      }
    });
    const handOff = (work: Promise<void>): void => {
      work.catch((error: unknown) => {
        STDERR.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
      });
    };
    trap("USR1", () => handOff(this.phasedRestart()));
    trap("USR2", () => handOff(this.restart()));
    trap("TERM", () => handOff(this.stop()));
    trap("INT", () => handOff(this.stop()));
    try {
      await stopped;
    } finally {
      monitor.kill();
      this.#read.close();
      this.#write.close();
    }
  }

  #onStopped: () => void = () => {};

  /** @noRailsEquivalent PERMANENT */
  async boot(): Promise<void> {
    const plugins = new PluginLoader();
    for (const name of this.options.plugins ?? []) await plugins.create(name);
    await plugins.fireStarts(this);
    this.#background = Plugins.fireBackground();
    const count = this.options.workers ?? 0;
    for (let index = 0; index < count; index++) this.workers.push(this.spawnWorker(index));
    Promise.all(this.workers.map((worker) => worker!.listening))
      .then(async (listening) => {
        if (listening.every(Boolean)) await this.events.fireAfterBooted();
      })
      .catch((error: unknown) => {
        STDERR.write(
          `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
        );
      });
  }

  /** @noRailsEquivalent PERMANENT */
  checkWorkers(): void {
    const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
    if (this.#nextCheck >= now) return;
    this.#nextCheck = now + (this.options.workerCheckInterval ?? DEFAULTS.workerCheckInterval);
    this.timeoutWorkers();
  }

  /** @noRailsEquivalent PERMANENT */
  timeoutWorkers(): void {
    const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
    for (const worker of this.workers) {
      if (worker == null || worker.stopping || worker.timedOut) continue;
      const timeout = worker.booted
        ? (this.options.workerTimeout ?? DEFAULTS.workerTimeout)
        : (this.options.workerBootTimeout ?? DEFAULTS.workerBootTimeout);
      if (worker.lastCheckin + timeout > now) continue;
      const details = worker.booted
        ? `(Worker ${worker.index} failed to check in within ${timeout} seconds)`
        : `(Worker ${worker.index} failed to boot within ${timeout} seconds)`;
      stdout.write(`! Terminating timed out worker ${details}: ${worker.pid}\n`);
      worker.timedOut = true;
      try {
        Process.kill("KILL", worker.pid);
      } catch (error) {
        if (!(error instanceof Errno.ESRCH)) throw error;
      }
    }
  }

  /** @noRailsEquivalent PERMANENT */
  spawnWorker(index: number): Worker {
    let listened!: (value: boolean) => void;
    let listenedOnce = false;
    let exited!: () => void;
    const worker: Worker = {
      index,
      pid: 0,
      stopping: false,
      booted: false,
      lastCheckin: Process.clockGettime(Process.CLOCK_MONOTONIC),
      timedOut: false,
      listening: new Promise<boolean>((resolve) => (listened = resolve)),
      exited: new Promise<void>((resolve) => (exited = resolve)),
    };
    worker.pid = rbClusterFork(
      this.entry,
      {
        rackupClusterWorker: index,
        rackup: {
          ...this.options.rackup,
          persistentTimeout:
            this.options.rackup?.persistentTimeout ?? this.options.persistentTimeout,
        },
        workerCheckInterval: this.options.workerCheckInterval ?? DEFAULTS.workerCheckInterval,
      },
      () => {
        listenedOnce = true;
        worker.booted = true;
        worker.lastCheckin = Process.clockGettime(Process.CLOCK_MONOTONIC);
        listened(true);
      },
      () => {
        listened(false);
        exited();
        if (worker.stopping || this.stopping) return;
        if (!listenedOnce && !worker.timedOut) {
          STDERR.write(`* Worker ${index} (PID: ${worker.pid}) exited before listening\n`);
          return;
        }
        stdout.write(`* Worker ${index} (PID: ${worker.pid}) exited, restarting\n`);
        if (this.workers[index] === worker) this.workers[index] = this.spawnWorker(index);
      },
      [this.#write],
    );
    return worker;
  }

  /** @noRailsEquivalent PERMANENT */
  async stopWorker(worker: Worker): Promise<void> {
    worker.stopping = true;
    try {
      Process.kill("TERM", worker.pid);
    } catch {
      return;
    }
    await worker.exited;
  }

  /** @noRailsEquivalent PERMANENT */
  phasedRestart(): Promise<void> {
    return (this.#restarting ??= (async () => {
      try {
        for (let index = 0; index < this.workers.length; index++) {
          if (this.stopping) return;
          const old = this.workers[index]!;
          const replacement = this.spawnWorker(index);
          this.workers[index] = replacement;
          if (!(await replacement.listening)) {
            if (this.workers[index] === replacement) this.workers[index] = old;
            return;
          }
          await this.stopWorker(old);
        }
      } finally {
        this.#restarting = null;
      }
    })());
  }

  /** @noRailsEquivalent PERMANENT */
  restart(): Promise<void> {
    return (this.#restarting ??= new Thread(async () => {
      try {
        const old = this.workers.splice(0);
        await Promise.all(old.map((worker) => this.stopWorker(worker!)));
        if (this.stopping) return;
        for (const thread of this.#background.splice(0)) thread.kill();
        await this.events.fireBeforeRestart();
        if (this.stopping) return;
        await this.events.fireAfterStopped();
        this.events = new Events();
        const configFiles = this.options.configFiles ?? [];
        if (configFiles.length > 0) {
          const dsl = new DSL();
          for (const f of configFiles) await dsl.loadFrom(f);
          for (const key of Object.keys(this.options)) {
            if (key !== "rackup" && key !== "configFiles") delete this.options[key];
          }
          Object.assign(this.options, dsl.options);
        }
        await this.boot();
        await Promise.all(this.workers.map((worker) => worker!.listening));
      } finally {
        this.#restarting = null;
      }
    }).value());
  }

  /** @noRailsEquivalent PERMANENT */
  stop(): Promise<void> {
    return (this.#stopped ??= (async () => {
      this.stopping = true;
      for (const thread of this.#background.splice(0)) thread.kill();
      stdout.write("- Gracefully stopping, waiting for requests to finish\n");
      await Promise.all(this.workers.splice(0).map((worker) => this.stopWorker(worker!)));
      if (this.options.pidfile != null) await File.deleteAsync(this.options.pidfile);
      await this.events.fireAfterStopped();
      this.#onStopped();
    })());
  }
}
