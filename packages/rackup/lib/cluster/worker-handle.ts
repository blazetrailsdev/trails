import { Errno } from "@blazetrails/ruby-compat/errno";
import { Process } from "@blazetrails/ruby-compat/process";
import { DEFAULTS } from "../dsl.js";
import type { ClusterOptions } from "../cluster.js";

/** @noRailsEquivalent PERMANENT */
const WORKER_MAX_KEYS = ["backlogMax", "reactorMax"];

/** @noRailsEquivalent PERMANENT */
export class WorkerHandle {
  /** @noRailsEquivalent PERMANENT */
  readonly index: number;
  /** @noRailsEquivalent PERMANENT */
  pid: number | null;
  /** @noRailsEquivalent PERMANENT */
  readonly phase: number;
  /** @noRailsEquivalent PERMANENT */
  signal: "TERM" | "KILL" = "TERM";
  /** @noRailsEquivalent PERMANENT */
  readonly startedAt = new Date();
  /** @noRailsEquivalent PERMANENT */
  lastCheckin = Process.clockGettime(Process.CLOCK_MONOTONIC);
  /** @noRailsEquivalent PERMANENT */
  lastStatus: Record<string, number> = {};
  /** @noRailsEquivalent PERMANENT */
  hasExited = false;
  /** @noRailsEquivalent PERMANENT */
  replaces: WorkerHandle | null = null;
  /** @noRailsEquivalent PERMANENT */
  listening!: Promise<boolean>;
  /** @noRailsEquivalent PERMANENT */
  exited!: Promise<void>;
  readonly #options: ClusterOptions;
  #stage: "started" | "booted" = "started";
  #firstTermSent: number | null = null;
  #term = false;
  #workerMax: number[] = WORKER_MAX_KEYS.map(() => 0);

  /** @noRailsEquivalent PERMANENT */
  constructor(idx: number, pid: number | null, phase: number, options: ClusterOptions) {
    this.index = idx;
    this.pid = pid;
    this.phase = phase;
    this.#options = options;
  }

  /** @noRailsEquivalent PERMANENT */
  isBooted(): boolean {
    return this.#stage === "booted";
  }

  /** @noRailsEquivalent PERMANENT */
  bootBang(): void {
    this.lastCheckin = Process.clockGettime(Process.CLOCK_MONOTONIC);
    this.#stage = "booted";
  }

  /** @noRailsEquivalent PERMANENT */
  isTerm(): boolean {
    return this.#term;
  }

  /** @noRailsEquivalent PERMANENT */
  pingBang(status: string): void {
    const hsh: Record<string, number> = {};
    for (const kv of status.replace(/[}{"]/g, "").trim().split(", ")) {
      const [k, v] = kv.split(":");
      if (v !== undefined) hsh[k] = Number.parseInt(v, 10);
    }
    WORKER_MAX_KEYS.forEach((key, idx) => {
      if (!Object.hasOwn(hsh, key)) return;
      if (hsh[key] < this.#workerMax[idx]) hsh[key] = this.#workerMax[idx];
      else this.#workerMax[idx] = hsh[key];
    });
    this.lastCheckin = Process.clockGettime(Process.CLOCK_MONOTONIC);
    this.lastStatus = hsh;
  }

  /** @noRailsEquivalent PERMANENT */
  resetMax(): void {
    this.#workerMax.fill(0);
  }

  /** @noRailsEquivalent PERMANENT */
  pingTimeout(): number {
    return (
      this.lastCheckin +
      (this.isBooted()
        ? (this.#options.workerTimeout ?? DEFAULTS.workerTimeout)
        : (this.#options.workerBootTimeout ?? DEFAULTS.workerBootTimeout))
    );
  }

  /** @noRailsEquivalent PERMANENT */
  term(): void {
    const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
    const timeout = this.#options.workerShutdownTimeout ?? DEFAULTS.workerShutdownTimeout;
    if (this.#firstTermSent !== null && now - this.#firstTermSent > timeout) {
      this.signal = "KILL";
    } else {
      this.#term = true;
      this.#firstTermSent ??= now;
    }
    try {
      if (this.pid !== null) Process.kill(this.signal, this.pid);
    } catch (error) {
      if (!(error instanceof Errno.ESRCH)) throw error;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  kill(): void {
    this.signal = "KILL";
    this.term();
  }
}
