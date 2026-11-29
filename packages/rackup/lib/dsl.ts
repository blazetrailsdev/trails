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
  plugins?: string[];
}

/** @noRailsEquivalent PERMANENT */
export class DSL {
  /** @noRailsEquivalent PERMANENT */
  readonly options: DSLOptions;

  /** @noRailsEquivalent PERMANENT */
  constructor(options: DSLOptions = {}) {
    this.options = options;
    const webConcurrency = ENV["WEB_CONCURRENCY"];
    this.options.workers ??=
      webConcurrency == null ? 0 : Number.parseInt(String(webConcurrency), 10);
  }

  /** @noRailsEquivalent PERMANENT */
  async _loadFrom(path: string): Promise<void> {
    const mod = (await import(path)) as { default?: (this: DSL) => unknown };
    await mod.default?.call(this);
  }

  /** @noRailsEquivalent PERMANENT */
  threads(min: number | string, max: number | string = min): void {
    const minThreads = Number(min);
    const maxThreads = Number(max);
    if (minThreads > maxThreads) {
      throw new Error(
        `The minimum (${minThreads}) number of threads must be less than or equal to the max (${maxThreads})`,
      );
    }
    this.options.minThreads = minThreads;
    this.options.maxThreads = maxThreads;
  }

  /** @noRailsEquivalent PERMANENT */
  workers(count: number | string): void {
    this.options.workers = Number.parseInt(String(count), 10);
  }

  /** @noRailsEquivalent PERMANENT */
  port(port: number | string, host: string | null = null): void {
    this.bind(`tcp://${host ?? "0.0.0.0"}:${Number.parseInt(String(port), 10)}`);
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
  plugin(name: string): void {
    (this.options.plugins ??= []).push(String(name));
  }
}
