import {
  File,
  Process,
  STDERR,
  rbClusterFork,
  rbForkPayload,
  stdout,
  trap,
} from "@blazetrails/ruby-compat";

/** @noRailsEquivalent PERMANENT */
export interface ClusterOptions {
  /** @noRailsEquivalent PERMANENT */
  workers?: number;
  /** @noRailsEquivalent PERMANENT */
  pidfile?: string | null;
}

interface Worker {
  index: number;
  pid: number;
  stopping: boolean;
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
  #restarting: Promise<void> | null = null;
  #stopped: Promise<void> | null = null;

  /** @noRailsEquivalent PERMANENT */
  constructor(entry: string, options: ClusterOptions = {}) {
    this.entry = entry;
    this.options = options;
  }

  /** @noRailsEquivalent PERMANENT */
  async run(): Promise<void> {
    if (this.options.pidfile != null) await this.#writePid();
    const count = this.options.workers ?? 0;
    stdout.write(`* Cluster master PID: ${Process.pid}\n* Workers: ${count}\n`);
    for (let index = 0; index < count; index++) this.workers.push(this.#spawnWorker(index));
    const stopped = new Promise<void>((resolve) => (this.#onStopped = resolve));
    trap("USR1", () => this.#handOff(this.phasedRestart()));
    trap("USR2", () => this.#handOff(this.restart()));
    trap("TERM", () => this.#handOff(this.stop()));
    await stopped;
  }

  #onStopped: () => void = () => {};

  #handOff(work: Promise<void>): void {
    work.catch((error: unknown) => {
      STDERR.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    });
  }

  #spawnWorker(index: number): Worker {
    let listened!: (value: boolean) => void;
    let listenedOnce = false;
    let exited!: () => void;
    const worker: Worker = {
      index,
      pid: 0,
      stopping: false,
      listening: new Promise<boolean>((resolve) => (listened = resolve)),
      exited: new Promise<void>((resolve) => (exited = resolve)),
    };
    worker.pid = rbClusterFork(
      this.entry,
      { rackupClusterWorker: index },
      () => {
        listenedOnce = true;
        listened(true);
      },
      () => {
        listened(false);
        exited();
        if (worker.stopping || this.stopping) return;
        if (!listenedOnce) {
          STDERR.write(`* Worker ${index} (PID: ${worker.pid}) exited before listening\n`);
          return;
        }
        stdout.write(`* Worker ${index} (PID: ${worker.pid}) exited, restarting\n`);
        if (this.workers[index] === worker) this.workers[index] = this.#spawnWorker(index);
      },
    );
    return worker;
  }

  async #stopWorker(worker: Worker): Promise<void> {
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
          const replacement = this.#spawnWorker(index);
          this.workers[index] = replacement;
          if (!(await replacement.listening)) {
            if (this.workers[index] === replacement) this.workers[index] = old;
            return;
          }
          await this.#stopWorker(old);
        }
      } finally {
        this.#restarting = null;
      }
    })());
  }

  /** @noRailsEquivalent PERMANENT */
  restart(): Promise<void> {
    return (this.#restarting ??= (async () => {
      try {
        const old = this.workers.splice(0);
        await Promise.all(old.map((worker) => this.#stopWorker(worker!)));
        if (this.stopping) return;
        for (let index = 0; index < old.length; index++)
          this.workers.push(this.#spawnWorker(index));
        await Promise.all(this.workers.map((worker) => worker!.listening));
      } finally {
        this.#restarting = null;
      }
    })());
  }

  /** @noRailsEquivalent PERMANENT */
  stop(): Promise<void> {
    return (this.#stopped ??= (async () => {
      this.stopping = true;
      stdout.write("- Gracefully stopping, waiting for requests to finish\n");
      await Promise.all(this.workers.splice(0).map((worker) => this.#stopWorker(worker!)));
      if (this.options.pidfile != null) await File.deleteAsync(this.options.pidfile);
      this.#onStopped();
    })());
  }

  async #writePid(): Promise<void> {
    const pidfile = this.options.pidfile!;
    await File.writeAsync(pidfile, `${Process.pid}`);
  }
}
