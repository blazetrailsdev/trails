import "../constants.telemetry.generated.js";
import { Map } from "@blazetrails/ruby-compat/concurrent/map";
import { TimerTask } from "@blazetrails/ruby-compat/concurrent/timer-task";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import type { Net } from "@blazetrails/ruby-compat/net/protocol";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { atExit, env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { FixedThreadPool } from "@blazetrails/ruby-compat/thread-pool-executor";
import { Thread } from "@blazetrails/ruby-compat/thread";
import type { Client } from "../adapters/http/client.js";
import { Feature } from "../feature.js";
import { Typecast } from "../typecast.js";
import { BackoffPolicy } from "./telemetry/backoff-policy.js";
import { Instrumenter } from "./telemetry/instrumenter.js";
import { MetricStorage } from "./telemetry/metric-storage.js";
import { Metric } from "./telemetry/metric.js";
import { Submitter } from "./telemetry/submitter.js";

type HTTPResponse = InstanceType<typeof Net.HTTPResponse>;
type Drained = Hash<Metric, number>;

export interface CloudConfiguration {
  readonly telemetry: Pick<Telemetry, "record">;
  endpointKey(): readonly (string | null)[];
  httpClient(): Pick<Client, "addHeader" | "post" | "postSync">;
  log(message: string, options?: { level?: "debug" | "info" | "error" }): void;
  instrument(name: string, payload?: Record<string, unknown>): unknown;
}

export class Telemetry {
  static readonly BackoffPolicy: typeof BackoffPolicy = BackoffPolicy;
  static readonly Instrumenter: typeof Instrumenter = Instrumenter;
  static readonly Metric: typeof Metric = Metric;
  static readonly MetricStorage: typeof MetricStorage = MetricStorage;
  static readonly Submitter: typeof Submitter = Submitter;

  /** @internal */
  private static _instances: Map<readonly (string | null)[], Telemetry> | undefined;

  /** @internal */
  private static instances(): Map<readonly (string | null)[], Telemetry> {
    return (this._instances ??= new Map());
  }

  static async reset(): Promise<void> {
    for (const instance of this.instances().values()) await instance.stop();
    this.instances().clear();
  }

  static instanceFor(cloudConfiguration: CloudConfiguration): Telemetry {
    return this.instances().computeIfAbsent(
      cloudConfiguration.endpointKey(),
      () => new this(cloudConfiguration),
    );
  }

  readonly cloudConfiguration: CloudConfiguration;

  submitter: (drained: Drained) => Promise<[response: HTTPResponse | null, error: unknown] | null>;

  /** @internal */
  private _pid: number;
  /** @internal */
  private _mutex: Mutex;
  /** @internal */
  private _metricStorage!: MetricStorage;
  /** @internal */
  private _pool!: FixedThreadPool;
  /** @internal */
  private _queued = new Set<Drained>();
  /** @internal */
  private _timer!: TimerTask;
  /** @internal */
  private _interval!: number;
  /** @internal */
  private _shutdownTimeout!: number;

  get metricStorage(): MetricStorage {
    return this._metricStorage;
  }

  get pool(): FixedThreadPool {
    return this._pool;
  }

  get timer(): TimerTask {
    return this._timer;
  }

  get interval(): number {
    return this._interval;
  }

  get shutdownTimeout(): number {
    return this._shutdownTimeout;
  }

  constructor(cloudConfiguration: CloudConfiguration) {
    this._pid = Process.pid;
    this._mutex = new Mutex();
    this.cloudConfiguration = cloudConfiguration;
    this.interval = toF(ENV["FLIPPER_TELEMETRY_INTERVAL"] ?? 60);
    this.shutdownTimeout = toF(ENV["FLIPPER_TELEMETRY_SHUTDOWN_TIMEOUT"] ?? 5);
    const submitter: Telemetry["submitter"] = async (drained) =>
      await new Submitter(this.cloudConfiguration).call(drained);
    this.submitter = submitter;
    this.startBang();
    atExit(() => {
      this.info("action=stop");
      if (this._pool.isShutdown()) return;
      if (!this._pool.isShuttingdown()) this._queued.add(this._metricStorage.drain());
      const drained: Drained = new Hash();
      for (const batch of this._queued) {
        for (const [metric, value] of batch) {
          drained.set(metric, (drained.get(metric) ?? 0) + value);
        }
      }
      if (drained.size === 0) return;
      if (this.submitter !== submitter) {
        this.error("action=stop error=a custom submitter cannot run at exit");
        return;
      }
      try {
        new Submitter(this.cloudConfiguration).callSync(drained, this._shutdownTimeout);
      } catch (error) {
        this.error(`action=stop error=${rbInspect(error)}`);
      }
    });
  }

  async record(name: string, payload: Record<string, unknown>): Promise<void> {
    if (name !== Feature.InstrumentationName) return;
    if (payload.operation !== "enabled?") return;
    await this.detectForking();

    const metric = new Metric(rbObjAsString(payload.feature_name), payload.result);
    this._metricStorage.increment(metric);
  }

  async start(): Promise<void> {
    await this._mutex.synchronize(() => this.startBang());
  }

  async stop(): Promise<void> {
    await this._mutex.synchronize(async () => await this.stopBang());
  }

  async restart(): Promise<void> {
    await this._mutex.synchronize(async () => await this.restartBang());
  }

  set interval(value: unknown) {
    const newInterval = Math.max(Typecast.toFloat(value), 10);
    if (this._timer != null) this._timer.executionInterval = newInterval;
    this._interval = newInterval;
  }

  set shutdownTimeout(value: unknown) {
    const newShutdownTimeout = Math.max(Typecast.toFloat(value), 0.1);
    this._shutdownTimeout = newShutdownTimeout;
  }

  /** @internal */
  private startBang(): void {
    this.info("action=start");

    this._metricStorage = new MetricStorage();
    this._queued = new Set();

    this._pool = new FixedThreadPool(1, {
      maxQueue: 20,
      fallbackPolicy: "discard",
      name: "flipper-telemetry-post-to-cloud-pool",
    });

    this._timer = TimerTask.execute(
      {
        executionInterval: this.interval,
        name: "flipper-telemetry-post-to-pool-timer",
      },
      () => this.postToPool(),
    );
  }

  /** @internal */
  private async stopBang(): Promise<void> {
    this.info("action=stop");

    if (this._timer != null) {
      this.debug("action=timer_shutdown_start");
      this._timer.shutdown();
      const timerTerminationResult = await this._timer.waitForTermination(1);
      if (!timerTerminationResult) this._timer.kill();
      this.debug(`action=timer_shutdown_end result=${timerTerminationResult}`);
    }

    if (this._pool != null) {
      this.postToPool();
      this.debug("action=pool_shutdown_start");
      this._pool.shutdown();
      const poolTerminationResult = await this._pool.waitForTermination(this._shutdownTimeout);
      if (!poolTerminationResult) this._pool.kill();
      this.debug(`action=pool_shutdown_end result=${poolTerminationResult}`);
    }
  }

  /** @internal */
  private async restartBang(): Promise<void> {
    await this.stopBang();
    this.startBang();
  }

  /** @internal */
  private async detectForking(): Promise<void> {
    if (this._pid === Process.pid) return;

    await this._mutex.synchronize(async () => {
      if (this._pid === Process.pid) return;
      this.info(`action=fork_detected pid_was=${this._pid} pid_is=${Process.pid}`);
      await this.restartBang();
      this._pid = Process.pid;
    });
  }

  /** @internal */
  private postToPool(): void {
    try {
      const drained = this._metricStorage.drain();
      if (drained.size === 0) return;
      this.debug(`action=post_to_pool metrics=${drained.size}`);
      const queued = this._queued;
      queued.add(drained);
      const posted = this._pool.post(async () => {
        queued.delete(drained);
        await this.postToCloud(drained);
      });
      if (!posted) queued.delete(drained);
    } catch (error) {
      if (error instanceof Exception && !(error instanceof StandardError)) throw error;
      this.error(`action=post_to_pool error=${rbInspect(error)}`);
    }
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  private async postToCloud(drained: Drained): Promise<void> {
    Thread.current().holdsProcess = false;
    try {
      this.debug(`action=post_to_cloud metrics=${drained.size}`);
      const [result, error] = (await this.submitter(drained)) ?? [null, null];
      let response = result;
      this.debug(
        `action=post_to_cloud response=${rbInspect(response)} body=${rbInspect(response?.body ?? null)} error=${rbInspect(error)}`,
      );

      if (error != null && rbObjRespondTo(error, "response")) {
        response ??= (error as { response: HTTPResponse }).response;
      }

      if (response) {
        if (Typecast.toBoolean(response.get("telemetry-shutdown"))) {
          this.debug(
            "action=telemetry_shutdown message=The server has requested that telemetry be shut down.",
          );
          new Thread(async () => await this.stop());
          return;
        }

        const interval = response.get("telemetry-interval");
        if (interval != null) {
          this.interval = interval;
        }
      }
    } catch (error) {
      if (Thread.current().toKill) throw error;
      if (error instanceof Exception && !(error instanceof StandardError)) throw error;
      this.error(`action=post_to_cloud error=${rbInspect(error)}`);
    }
  }

  /** @internal */
  private error(message: string): void {
    this.cloudConfiguration.log(message, { level: "error" });
  }

  /** @internal */
  private info(message: string): void {
    this.cloudConfiguration.log(message, { level: "info" });
  }

  /** @internal */
  private debug(message: string): void {
    this.cloudConfiguration.log(message);
  }
}
