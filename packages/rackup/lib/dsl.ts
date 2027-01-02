import { File } from "@blazetrails/ruby-compat/file";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { getOs } from "@blazetrails/ruby-compat/os-adapter";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import type { ClusterOptions } from "./cluster.js";

/** @noRailsEquivalent PERMANENT */
export interface DSLOptions extends ClusterOptions {
  /** @noRailsEquivalent PERMANENT */
  minThreads?: number;
  /** @noRailsEquivalent PERMANENT */
  maxThreads?: number;
  /** @noRailsEquivalent PERMANENT */
  binds?: string[];
  /** @noRailsEquivalent PERMANENT */
  environment?: string;
  /** @noRailsEquivalent PERMANENT */
  persistentTimeout?: number;
  /** @noRailsEquivalent PERMANENT */
  firstDataTimeout?: number;
  /** @noRailsEquivalent PERMANENT */
  forceShutdownAfter?: number;
}

/** @noRailsEquivalent PERMANENT */
export const DEFAULTS = Object.freeze({
  autoTrimTime: 30,
  firstDataTimeout: 30,
  forceShutdownAfter: -1,
  maxThreads: 5,
  minThreads: 0,
  persistentTimeout: 65,
  reapingTime: 1,
  workerBootTimeout: 60,
  workerCheckInterval: 5,
  workerShutdownTimeout: 30,
  workerTimeout: 60,
});

let loads = 0;

/** @noRailsEquivalent PERMANENT */
export class DSL {
  /** @noRailsEquivalent PERMANENT */
  static async configFiles(
    options: { configFiles?: string | string[]; environment?: string } = {},
  ): Promise<string[]> {
    const files = [options.configFiles ?? []].flat();
    if (files.length === 1 && files[0] === "-") return [];
    if (files.length > 0) return files.map((f) => File.expandPath(f));
    const environment =
      options.environment ?? ENV["APP_ENV"] ?? ENV["RACK_ENV"] ?? ENV["RAILS_ENV"] ?? "development";
    for (const f of [`config/puma/${environment}.ts`, "config/puma.ts"]) {
      const path = File.expandPath(f);
      if (await File.isExistAsync(path)) return [path];
    }
    return [];
  }

  /** @noRailsEquivalent PERMANENT */
  readonly options: DSLOptions;

  /** @noRailsEquivalent PERMANENT */
  constructor(options: DSLOptions = {}) {
    this.options = options;
    if (this.options.workers == null) this.workers(ENV["WEB_CONCURRENCY"] ?? 0);
  }

  /** @noRailsEquivalent PERMANENT */
  async loadFrom(path: string): Promise<void> {
    const url = new URL("file:///");
    url.pathname = path;
    url.search = String((loads += 1));
    const mod = (await import(url.href)) as { default: (this: DSL) => unknown };
    await mod.default.call(this);
  }

  /** @noRailsEquivalent PERMANENT */
  threads(min: number | string | null, max: number | string | null = min): void {
    const minThreads = Number(kernelInteger(min));
    const maxThreads = Number(kernelInteger(max));
    if (minThreads > maxThreads) {
      throw new RuntimeError(
        `The minimum (${minThreads}) number of threads must be less than or equal to the max (${maxThreads})`,
      );
    }
    if (maxThreads < 1) {
      throw new RuntimeError(
        `The maximum number of threads (${maxThreads}) must be greater than 0`,
      );
    }
    this.options.minThreads = minThreads;
    this.options.maxThreads = maxThreads;
  }

  /** @noRailsEquivalent PERMANENT */
  workers(count: number | string): void {
    this.options.workers =
      count === "auto" ? getOs().availableParallelism() : Number(kernelInteger(count));
  }

  /** @noRailsEquivalent PERMANENT */
  port(port: number | string, host: string | null = null): void {
    this.bind(`tcp://${host ?? "0.0.0.0"}:${Number(kernelInteger(port))}`);
  }

  /** @noRailsEquivalent PERMANENT */
  bind(url: string): void {
    (this.options.binds ??= []).push(url);
  }

  /** @noRailsEquivalent PERMANENT */
  pidfile(path: string): void {
    this.options.pidfile = String(path);
  }

  /** @noRailsEquivalent PERMANENT */
  environment(environment: string): void {
    this.options.environment = environment;
  }

  /** @noRailsEquivalent PERMANENT */
  forceShutdownAfter(val: number | string = ":forever"): void {
    const i = val === ":forever" ? -1 : val === ":immediately" ? 0 : kernelFloat(val);
    this.options.forceShutdownAfter = i;
  }

  /** @noRailsEquivalent PERMANENT */
  firstDataTimeout(seconds: number | string): void {
    this.options.firstDataTimeout = Number(kernelInteger(seconds));
  }

  /** @noRailsEquivalent PERMANENT */
  persistentTimeout(seconds: number | string): void {
    this.options.persistentTimeout = Number(kernelInteger(seconds));
  }

  /** @noRailsEquivalent PERMANENT */
  workerCheckInterval(interval: number | string): void {
    this.options.workerCheckInterval = Number(kernelInteger(interval));
  }

  /** @noRailsEquivalent PERMANENT */
  workerTimeout(timeout: number | string): void {
    const seconds = Number(kernelInteger(timeout));
    const min = this.options.workerCheckInterval ?? DEFAULTS.workerCheckInterval;
    if (seconds <= min) {
      throw new RuntimeError(
        `The minimum worker_timeout must be greater than the worker reporting interval (${min})`,
      );
    }
    this.options.workerTimeout = seconds;
  }

  /** @noRailsEquivalent PERMANENT */
  workerBootTimeout(timeout: number | string): void {
    this.options.workerBootTimeout = Number(kernelInteger(timeout));
  }

  /** @noRailsEquivalent PERMANENT */
  workerShutdownTimeout(timeout: number | string): void {
    this.options.workerShutdownTimeout = Number(kernelInteger(timeout));
  }

  /** @noRailsEquivalent PERMANENT */
  plugin(name: string): void {
    (this.options.plugins ??= []).push(String(name));
  }
}
