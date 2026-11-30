import { kernelInteger } from "@blazetrails/ruby-compat";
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
}

/** @noRailsEquivalent PERMANENT */
export class DSL {
  /** @noRailsEquivalent PERMANENT */
  readonly options: DSLOptions;

  /** @noRailsEquivalent PERMANENT */
  constructor(options: DSLOptions = {}) {
    this.options = options;
    this.options.workers ??= Number(kernelInteger(ENV["WEB_CONCURRENCY"] ?? 0));
  }

  /** @noRailsEquivalent PERMANENT */
  async loadFrom(path: string): Promise<void> {
    const url = new URL("file:///");
    url.pathname = path;
    const mod = (await import(url.href)) as { default: (this: DSL) => unknown };
    await mod.default.call(this);
  }

  /** @noRailsEquivalent PERMANENT */
  threads(min: number | string, max: number | string = min): void {
    const minThreads = Number(kernelInteger(min));
    const maxThreads = Number(kernelInteger(max));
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
    this.options.workers = Number(kernelInteger(count));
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
  plugin(name: string): void {
    (this.options.plugins ??= []).push(String(name));
  }
}
