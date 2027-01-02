import { File } from "@blazetrails/ruby-compat/file";
import { IO, type PipeIO, STDERR } from "@blazetrails/ruby-compat/io";
import { rbClusterFork, rbForkPayload } from "@blazetrails/ruby-compat/kernel-fork";
import { Process } from "@blazetrails/ruby-compat/process";
import { stdout, trap } from "@blazetrails/ruby-compat/process-adapter";
import { RUBY_ENGINE, RUBY_PATCHLEVEL, RUBY_VERSION } from "@blazetrails/ruby-compat/ruby-platform";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { WorkerHandle } from "./cluster/worker-handle.js";
import { DEFAULTS, DSL } from "./dsl.js";
import { Events, LogWriter, PluginLoader, Plugins } from "./plugin.js";
import { VERSION } from "./version.js";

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
  workerShutdownTimeout?: number;
  /** @noRailsEquivalent PERMANENT */
  [key: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface WorkerStats {
  /** @noRailsEquivalent PERMANENT */
  startedAt: string;
  /** @noRailsEquivalent PERMANENT */
  pid: number | null;
  /** @noRailsEquivalent PERMANENT */
  index: number;
  /** @noRailsEquivalent PERMANENT */
  phase: number;
  /** @noRailsEquivalent PERMANENT */
  booted: boolean;
  /** @noRailsEquivalent PERMANENT */
  lastCheckin: string;
  /** @noRailsEquivalent PERMANENT */
  lastStatus: Record<string, number>;
}

/** @noRailsEquivalent PERMANENT */
export interface ClusterStats {
  /** @noRailsEquivalent PERMANENT */
  startedAt: string;
  /** @noRailsEquivalent PERMANENT */
  workers: number;
  /** @noRailsEquivalent PERMANENT */
  phase: number;
  /** @noRailsEquivalent PERMANENT */
  bootedWorkers: number;
  /** @noRailsEquivalent PERMANENT */
  oldWorkers: number;
  /** @noRailsEquivalent PERMANENT */
  workerStatus: WorkerStats[];
  /** @noRailsEquivalent PERMANENT */
  versions: {
    /** @noRailsEquivalent PERMANENT */
    rackup: string;
    /** @noRailsEquivalent PERMANENT */
    ruby: {
      /** @noRailsEquivalent PERMANENT */
      engine: string;
      /** @noRailsEquivalent PERMANENT */
      version: string;
      /** @noRailsEquivalent PERMANENT */
      patchlevel: number;
    };
  };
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
  readonly workers: WorkerHandle[] = [];
  /** @noRailsEquivalent PERMANENT */
  phase = 0;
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
  #startedAt = new Date();
  readonly #stoppingWorkers = new Set<WorkerHandle>();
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
        if (req === "p") w.pingBang(result.slice(1).replace(/^\d+/, "").trimEnd());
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
    this.phase = 0;
    this.#startedAt = new Date();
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
      if (!w.hasExited) {
        if (w.isTerm()) w.term();
        continue;
      }
      stdout.write(`* Worker ${w.index} (PID: ${w.pid}) exited\n`);
      const old = w.isBooted() ? null : w.replaces;
      const i = this.workers.indexOf(w);
      if (old === null || old.hasExited) this.workers.splice(i, 1);
      else this.workers[i] = old;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  timeoutWorkers(): void {
    const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
    for (const w of this.workers) {
      if (w.isTerm() || w.hasExited || w.pingTimeout() > now) continue;
      const details = w.isBooted()
        ? `(Worker ${w.index} failed to check in within ${this.options.workerTimeout ?? DEFAULTS.workerTimeout} seconds)`
        : `(Worker ${w.index} failed to boot within ${this.options.workerBootTimeout ?? DEFAULTS.workerBootTimeout} seconds)`;
      stdout.write(`! Terminating timed out worker ${details}: ${w.pid}\n`);
      w.kill();
    }
  }

  /** @noRailsEquivalent PERMANENT */
  spawnWorker(index: number): WorkerHandle {
    let listened!: (value: boolean) => void;
    let exited!: () => void;
    const worker = new WorkerHandle(index, null, this.phase, this.options);
    worker.listening = new Promise<boolean>((resolve) => (listened = resolve));
    worker.exited = new Promise<void>((resolve) => (exited = resolve));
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
          firstDataTimeout: this.options.rackup?.firstDataTimeout ?? this.options.firstDataTimeout,
          forceShutdownAfter:
            this.options.rackup?.forceShutdownAfter ?? this.options.forceShutdownAfter,
        },
        workerCheckInterval: this.options.workerCheckInterval ?? DEFAULTS.workerCheckInterval,
      },
      () => {
        worker.bootBang();
        listened(true);
        if (this.#booted || !this.workers.every((w) => w.isBooted())) return;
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
  async stopWorker(worker: WorkerHandle): Promise<void> {
    this.#stoppingWorkers.add(worker);
    while (!worker.hasExited) {
      worker.term();
      let timer: ReturnType<typeof setTimeout>;
      const slept = new Promise<void>((resolve) => (timer = setTimeout(resolve, 200)));
      await Promise.race([worker.exited, slept]).finally(() => clearTimeout(timer));
    }
    this.#stoppingWorkers.delete(worker);
  }

  /** @noRailsEquivalent PERMANENT */
  phasedRestart(): Promise<void> {
    return (this.#restarting ??= (async () => {
      try {
        this.phase += 1;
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

  /** @noRailsEquivalent PERMANENT */
  stats(): ClusterStats {
    const utcIso8601 = (val: Date): string => val.toISOString().replace(/\.\d+Z$/, "Z");
    const oldWorkerCount = this.workers.filter((w) => w.phase !== this.phase).length;
    const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
    const workerStatus = this.workers.map((w) => {
      w.resetMax();
      return {
        startedAt: utcIso8601(w.startedAt),
        pid: w.pid,
        index: w.index,
        phase: w.phase,
        booted: w.isBooted(),
        lastCheckin: utcIso8601(new Date(Date.now() - (now - w.lastCheckin) * 1000)),
        lastStatus: w.lastStatus,
      };
    });
    return {
      startedAt: utcIso8601(this.#startedAt),
      workers: this.workers.length,
      phase: this.phase,
      bootedWorkers: workerStatus.filter((w) => w.booted).length,
      oldWorkers: oldWorkerCount,
      workerStatus,
      versions: {
        rackup: VERSION,
        ruby: { engine: RUBY_ENGINE(), version: RUBY_VERSION, patchlevel: RUBY_PATCHLEVEL },
      },
    };
  }
}
