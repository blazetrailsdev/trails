import "../constants.configuration.generated.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Exception } from "@blazetrails/ruby-compat/exception";
import type { HttpDebugOutput } from "@blazetrails/ruby-compat/http-adapter";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { camelized, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Set } from "@blazetrails/ruby-compat/set";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import type { Adapter } from "../adapter.js";
import { DualWrite } from "../adapters/dual-write.js";
import type { Client } from "../adapters/http/client.js";
import { Http } from "../adapters/http.js";
import { Memory } from "../adapters/memory.js";
import { Poll } from "../adapters/poll.js";
import { Synchronizer } from "../adapters/sync/synchronizer.js";
import type { Configuration as FlipperConfiguration } from "../configuration.js";
import type { Instrumenter } from "../feature.js";
import { Noop } from "../instrumenters/noop.js";
import { Poller } from "../poller.js";
import { Typecast } from "../typecast.js";
import { MemoryAdapter } from "./memory-adapter.js";
import type { SharedMemory } from "./shared-memory.js";
import { Telemetry } from "./telemetry.js";
import { UrlValidator } from "./url-validator.js";

type OptionName = keyof ConfigurationOptions & keyof Configuration;
type LogLevel = "debug" | "info" | "error";

export interface ConfigurationOptions {
  token?: string | null;
  url?: string;
  readTimeout?: number | string;
  openTimeout?: number | string;
  writeTimeout?: number | string;
  debugOutput?: HttpDebugOutput | null;
  instrumenter?: Instrumenter;
  localAdapter?: Adapter;
  syncInterval?: number | string;
  syncSecret?: string | null;
  logger?: Pick<Logger, LogLevel>;
  loggingEnabled?: boolean | string;
  telemetry?: Telemetry;
  telemetryEnabled?: boolean | string;
  memory?: SharedMemory | null;
  adapterBuilder?: Pick<FlipperConfiguration, "buildStore" | "wrap"> | null;
}

export class Configuration {
  static readonly VALID_SYNC_METHODS = new Set<string>(["poll", "webhook"]).freeze();

  static readonly DEFAULT_URL = "https://www.flippercloud.io/adapter";

  static readonly DEFAULT_POLL_SYNC_INTERVAL = 10;

  static readonly DEFAULT_WEBHOOK_SYNC_INTERVAL = 300;

  token!: string;
  readTimeout!: number;
  openTimeout!: number;
  writeTimeout!: number;
  debugOutput!: HttpDebugOutput | null;
  instrumenter!: Instrumenter;
  localAdapter!: Adapter;
  syncSecret!: string | null;
  logger!: Pick<Logger, LogLevel>;
  loggingEnabled!: boolean;
  telemetry!: Telemetry;
  telemetryEnabled!: boolean;

  /** @internal */
  private _url!: string;
  /** @internal */
  private _syncInterval: number | null = null;
  /** @internal */
  private _memory!: SharedMemory | null;
  /** @internal */
  private _adapterBuilder!: Pick<FlipperConfiguration, "buildStore" | "wrap"> | null;
  /** @internal */
  private _store!: Adapter;
  /** @internal */
  private _adapterBlock!: (adapter: Adapter) => Adapter;
  /** @internal */
  private _filled: Thread<Promise<void>> | null = null;

  constructor(options: ConfigurationOptions = {}) {
    this.setupAuth(options);
    this.setupLog(options);
    this.setupHttp(options);
    this.setupSync(options);
    this.setupAdapter(options);
    this.setupTelemetry(options);
  }

  get url(): string {
    return this._url;
  }

  adapter(): Adapter;
  adapter(block: (adapter: Adapter) => Adapter): (adapter: Adapter) => Adapter;
  adapter(block?: (adapter: Adapter) => Adapter): Adapter | ((adapter: Adapter) => Adapter) {
    if (block) {
      return (this._adapterBlock = block);
    } else {
      return this._adapterBlock(this.appAdapter());
    }
  }

  get syncInterval(): number {
    return (
      this._syncInterval ??
      (this.syncMethod() === "webhook"
        ? Configuration.DEFAULT_WEBHOOK_SYNC_INTERVAL
        : Configuration.DEFAULT_POLL_SYNC_INTERVAL)
    );
  }

  set syncInterval(value: number | null) {
    this._syncInterval = value;
  }

  async sync({ cacheBust = false }: { cacheBust?: boolean } = {}): Promise<null> {
    const remote = this.httpAdapter();
    const snapshot = new Memory(await remote.getAll({ cacheBust }));
    await snapshot.setSyncVersion(await remote.syncVersion());
    await this.poller().adapter.import(snapshot);

    if (this._memory) {
      await this._filled?.join();
      await this._memory.sync(
        await snapshot.syncVersion(),
        async () => await this.syncMemory(snapshot),
      );
    } else {
      await this.synchronize(snapshot);
    }
    return null;
  }

  syncMethod(): "poll" | "webhook" {
    if (this.syncSecret == null || this.syncSecret === "") {
      return "poll";
    } else {
      return "webhook";
    }
  }

  isMemoryReads(): boolean {
    return this._memory != null;
  }

  httpClient(): Client {
    return this.httpAdapter().client;
  }

  log(message: string, { level = "debug" }: { level?: LogLevel } = {}): void {
    if (!this.loggingEnabled) return;
    this.logger[level](`name=flipper_cloud ${message}`);
  }

  async instrument<T>(
    name: string,
    payload: Record<string, unknown> = {},
    block?: (payload: Record<string, unknown>) => T | Promise<T>,
  ): Promise<T | null | void> {
    return await this.instrumenter.instrument(name, payload, block);
  }

  set url(value: unknown) {
    this._url = UrlValidator.validate(value);
  }

  endpointKey(): readonly [url: string, token: string] {
    return Object.freeze([this.url, this.token] as const);
  }

  /** @internal */
  private appAdapter(): Adapter {
    return new DualWrite(this.pollAdapter(), this.httpAdapter());
  }

  /** @internal */
  private async synchronize(remote: Adapter): Promise<void> {
    await new Synchronizer(this.localAdapter, remote, { instrumenter: this.instrumenter }).call();
  }

  /** @internal */
  private async syncMemory(snapshot: Memory): Promise<void> {
    try {
      await this.synchronize(snapshot);
    } finally {
      await this.importMemory(snapshot);
    }
  }

  /** @internal */
  private async importMemory(snapshot: Memory): Promise<void> {
    try {
      if ((await snapshot.syncVersion())?.isOlderThan(await this._store.syncVersion())) {
        await this._memory!.import(this._store, { recopy: true });
      } else {
        await this._memory!.import(snapshot);
      }
    } catch (error) {
      if (error instanceof Exception && !(error instanceof StandardError)) throw error;
      await this._memory!.import(snapshot);
    }
  }

  /** @internal */
  private memoryAdapter(): Adapter {
    const filled = this._filled;
    this._filled = new Thread(async () => {
      await filled?.join();
      await this.fillMemory();
    });
    const refreshInterval =
      this.syncMethod() === "webhook" ? Configuration.DEFAULT_POLL_SYNC_INTERVAL : null;
    return this._adapterBuilder!.wrap(
      new MemoryAdapter(this._store, this._memory!, { refreshInterval }),
    );
  }

  /** @internal */
  private async fillMemory(): Promise<void> {
    try {
      const memory = this._memory!;
      if (!((await memory.syncVersion()) == null && (await memory.features()).size === 0)) return;
      await memory.import(this._store, { recopy: true });
    } catch (error) {
      if (error instanceof Exception && !(error instanceof StandardError)) throw error;
    }
  }

  /** @internal */
  private poller(): Poller {
    const poller = Poller.get(this.endpointKey(), {
      interval: this.syncInterval,
      remoteAdapter: this.httpAdapter(),
      instrumenter: this.instrumenter,
    });
    new Thread(async () => await poller.start());
    return poller;
  }

  /** @internal */
  private pollAdapter(): Poll {
    const poller = this.poller();
    if (!this._memory) return new Poll(poller, this.localAdapter);

    return new Poll(poller, this.memoryAdapter(), {
      after: this._filled!,
      synchronizer: async () => await this.syncPoll(poller.adapter, poller.syncedAt()),
    });
  }

  /** @internal */
  private async syncPoll(polled: Memory, polledAt: number): Promise<void> {
    const memory = this._memory!;
    let claimed = false;
    try {
      const version = await polled.syncVersion();
      if (await memory.isSynced(version)) {
        claimed = await memory.claimStoreCheck(polledAt);
        if (!claimed) return;
        if (rbEqual(await this._store.syncVersion(), version)) return;
      }

      const snapshot = await polled.snapshot();
      if (
        !rbEqual(await snapshot.syncVersion(), version) &&
        (await memory.isSynced(await snapshot.syncVersion()))
      ) {
        return;
      }

      await memory.sync(await snapshot.syncVersion(), async () => await this.syncMemory(snapshot));
    } catch (error) {
      if (error instanceof Exception && !(error instanceof StandardError)) throw error;
      if (claimed) await memory.releaseStoreCheck(polledAt);
    }
  }

  /** @internal */
  private httpAdapter(): Http {
    return new Http({
      url: this._url,
      readTimeout: this.readTimeout,
      openTimeout: this.openTimeout,
      writeTimeout: this.writeTimeout,
      maxRetries: 0,
      debugOutput: this.debugOutput,
      headers: {
        "flipper-cloud-token": this.token,
        "accept-encoding": "gzip",
      },
    });
  }

  /** @internal */
  private setupAuth(options: ConfigurationOptions): void {
    this.setOption("token", options, { required: true });
  }

  /** @internal */
  private setupLog(options: ConfigurationOptions): void {
    this.setOption("logging_enabled", options, { default: false, typecast: "boolean" });
    this.setOption("logger", options, {
      fromEnv: false,
      default: () => {
        if (this.loggingEnabled) {
          return new Logger(STDOUT);
        } else {
          return new Logger("/dev/null");
        }
      },
    });
  }

  /** @internal */
  private setupHttp(options: ConfigurationOptions): void {
    this.setOption("url", options, { default: Configuration.DEFAULT_URL });
    this.setOption("debug_output", options, { fromEnv: false });

    if (
      this.debugOutput == null &&
      Typecast.toBoolean(ENV["FLIPPER_CLOUD_DEBUG_OUTPUT_STDOUT"] ?? null)
    ) {
      this.debugOutput = STDOUT;
    }

    this.setOption("read_timeout", options, { default: 5, typecast: "float", minimum: 0.1 });
    this.setOption("open_timeout", options, { default: 2, typecast: "float", minimum: 0.1 });
    this.setOption("write_timeout", options, { default: 5, typecast: "float", minimum: 0.1 });
  }

  /** @internal */
  private setupSync(options: ConfigurationOptions): void {
    this.setOption("sync_secret", options);

    if (Object.hasOwn(options, "syncInterval") || "FLIPPER_CLOUD_SYNC_INTERVAL" in ENV) {
      this.setOption("sync_interval", options, { typecast: "float", minimum: 10 });
    }
  }

  /** @internal */
  private setupAdapter(options: ConfigurationOptions): void {
    const localAdapter = () => new Memory();
    this.setOption("local_adapter", options, { default: localAdapter, fromEnv: false });
    this._memory = options.memory ?? null;
    this._adapterBuilder = options.adapterBuilder ?? null;
    if (this._adapterBuilder) {
      this._store = this._adapterBuilder.buildStore();
      this.localAdapter = this._adapterBuilder.wrap(this._store);
    }
    this._adapterBlock = (adapter) => adapter;
  }

  /** @internal */
  private setupTelemetry(options: ConfigurationOptions): void {
    const telemetry = () => Telemetry.instanceFor(this);
    this.setOption("telemetry", options, { fromEnv: false, default: telemetry });

    this.setOption("telemetry_enabled", options, { default: true, typecast: "boolean" });
    const instrumenter = Object.hasOwn(options, "instrumenter") ? options.instrumenter! : Noop;
    this.instrumenter = this.telemetryEnabled
      ? new Telemetry.Instrumenter(this, instrumenter)
      : instrumenter;
  }

  /** @internal */
  private setOption(
    name: string,
    options: ConfigurationOptions,
    {
      default: default_ = null,
      typecast = null,
      minimum = null,
      fromEnv = true,
      required = false,
    }: {
      default?: unknown;
      typecast?: "boolean" | "float" | null;
      minimum?: number | null;
      fromEnv?: boolean;
      required?: boolean;
    } = {},
  ): void {
    const envVar = `FLIPPER_CLOUD_${name.toUpperCase()}`;
    const key = camelized(name) as OptionName;
    let value: unknown;
    if (Object.hasOwn(options, key)) {
      value = options[key];
    } else {
      const defaultValue: unknown = typeof default_ === "function" ? default_() : default_;
      if (fromEnv) {
        value = ENV[envVar] ?? defaultValue;
      } else {
        value = defaultValue;
      }
    }
    if (typecast) {
      value = Typecast[typecast === "boolean" ? "toBoolean" : "toFloat"](value).valueOf();
    }
    Object.assign(this, { [key]: value });
    if (minimum != null) this.enforceMinimum(name, minimum);

    if (required) {
      const optionValue = this[key];
      if (optionValue == null || optionValue === "") {
        let message = `Flipper::Cloud ${name} is missing. Please `;
        if (fromEnv) message += `set ${envVar} or `;
        message += `provide ${name} (e.g. Flipper::Cloud.new(${name}: value)).`;
        throw new ArgumentError(message);
      }
    }
  }

  /** @internal */
  private enforceMinimum(name: string, minimum: number): void {
    const key = camelized(name) as "readTimeout";
    const provided = this[key];
    if (provided != null && provided < minimum) {
      warn(
        `Flipper::Cloud#${name} must be at least ${minimum} seconds but was ${rbObjAsString(new Number(provided))}. Using ${minimum} seconds.`,
      );
      this[key] = minimum;
    }
  }
}
