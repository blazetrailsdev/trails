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
  hasExited: boolean;
  replaces: Worker | null;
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
  readonly workers: Worker[] = [];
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
  #booted = false;
  #isRestarting = false;
  readonly #stoppingWorkers = new Set<Worker>();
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
        if (req === "!") {
          this.#nextCheck = Process.clockGettime(Process.CLOCK_MONOTONIC);
          continue;
        }
        const pid = Number.parseInt(result.slice(1), 10);
        const w = this.workers
          .flatMap((x) => x.replaces ?? [])
          .concat(this.workers)
          .find((x) => x.pid === pid);
        if (w === undefined) continue;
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
    this.#booted = false;
    this.spawnWorkers();
  }

  /** @noRailsEquivalent PERMANENT */
  spawnWorkers(): void {
    const diff = (this.options.workers ?? 0) - this.workers.length;
    if (diff < 1) return;
    for (let i = 0; i < diff; i++) {
      const idx = this.nextWorkerIndex();
      this.workers.splice(idx, 0, this.spawnWorker(idx));
    }
  }

  /** @noRailsEquivalent PERMANENT */
  nextWorkerIndex(): number {
    const occupiedPositions = this.workers.map((worker) => worker.index);
    let idx = 0;
    while (occupiedPositions.includes(idx)) idx += 1;
    return idx;
  }

  /** @noRailsEquivalent PERMANENT */
  checkWorkers(): void {
    const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
    if (this.#nextCheck >= now) return;
    this.#nextCheck = now + (this.options.workerCheckInterval ?? DEFAULTS.workerCheckInterval);
    if (this.#isRestarting) return;
    this.timeoutWorkers();
    this.waitWorkers();
    this.spawnWorkers();
  }

  /** @noRailsEquivalent PERMANENT */
  waitWorkers(): void {
    for (const w of [...this.workers]) {
      if (!w.hasExited) continue;
      stdout.write(`* Worker ${w.index} (PID: ${w.pid}) exited\n`);
      const old = w.booted ? null : w.replaces;
      const i = this.workers.indexOf(w);
      if (old === null || old.hasExited) this.workers.splice(i, 1);
      else this.workers[i] = old;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  timeoutWorkers(): void {
    const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
    for (const worker of this.workers) {
      if (worker.stopping || worker.hasExited) continue;
      const timeout = worker.booted
        ? (this.options.workerTimeout ?? DEFAULTS.workerTimeout)
        : (this.options.workerBootTimeout ?? DEFAULTS.workerBootTimeout);
      if (worker.lastCheckin + timeout > now) continue;
      const details = worker.booted
        ? `(Worker ${worker.index} failed to check in within ${timeout} seconds)`
        : `(Worker ${worker.index} failed to boot within ${timeout} seconds)`;
      stdout.write(`! Terminating timed out worker ${details}: ${worker.pid}\n`);
      worker.stopping = true;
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
    let exited!: () => void;
    const worker: Worker = {
      index,
      pid: 0,
      stopping: false,
      booted: false,
      lastCheckin: Process.clockGettime(Process.CLOCK_MONOTONIC),
      hasExited: false,
      replaces: null,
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
          minThreads: this.options.rackup?.minThreads ?? this.options.minThreads,
          maxThreads: this.options.rackup?.maxThreads ?? this.options.maxThreads,
        },
        workerCheckInterval: this.options.workerCheckInterval ?? DEFAULTS.workerCheckInterval,
      },
      () => {
        worker.booted = true;
        worker.lastCheckin = Process.clockGettime(Process.CLOCK_MONOTONIC);
        listened(true);
        if (this.#booted || !this.workers.every((w) => w.booted)) return;
        this.#booted = true;
        this.events.fireAfterBooted().catch((error: unknown) => {
          STDERR.write(
            `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
          );
        });
      },
      () => {
        listened(false);
        exited();
        worker.hasExited = true;
        if (!this.stopping) this.#write.write("!\n");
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
    this.#stoppingWorkers.add(worker);
    await worker.exited;
    this.#stoppingWorkers.delete(worker);
  }

  /** @noRailsEquivalent PERMANENT */
  phasedRestart(): Promise<void> {
    return (this.#restarting ??= (async () => {
      try {
        for (let index = 0; index < this.workers.length; index++) {
          if (this.stopping) return;
          const old = this.workers[index];
          const replacement = this.spawnWorker(index);
          replacement.replaces = old;
          this.workers[index] = replacement;
          if (!(await replacement.listening)) return;
          replacement.replaces = null;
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
        this.#isRestarting = true;
        const old = this.workers.splice(0);
        await Promise.all(old.map((worker) => this.stopWorker(worker)));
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
        this.#isRestarting = false;
        await Promise.all(this.workers.map((worker) => worker.listening));
      } finally {
        this.#isRestarting = false;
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
      const workers = this.workers.splice(0).flatMap((w) => [w, w.replaces ?? []].flat());
      await Promise.all(
        [...this.#stoppingWorkers, ...workers].map((worker) => this.stopWorker(worker)),
      );
      if (this.options.pidfile != null) await File.deleteAsync(this.options.pidfile);
      await this.events.fireAfterStopped();
      this.#onStopped();
    })());
  }
}
