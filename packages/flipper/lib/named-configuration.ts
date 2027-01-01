import { AtomicFixnum } from "@blazetrails/ruby-compat/concurrent/atomic-fixnum";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbRequireLoaded } from "@blazetrails/ruby-compat/load";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import type { ConfigurationOptions } from "./cloud/configuration.js";
import type { SharedMemory } from "./cloud/shared-memory.js";
import { Configuration } from "./configuration.js";
import type { DSL } from "./dsl.js";
import { InvalidConfigurationValue } from "./errors.js";
import type { Instrumenter } from "./feature.js";
import { Groups } from "./groups.js";
import { Noop } from "./instrumenters/noop.js";
import { Registry } from "./registry.js";
import type { Group } from "./types/group.js";

export interface NamedCloudOptions {
  token?: string | null;
  syncSecret?: string | false | null;
  path?: string | null;
  instrumenter?: Instrumenter | null;
  [key: string]: unknown;
}

export interface CloudCredentials {
  token?: string | null;
  syncSecret?: string | false | null;
}

export type MemoizeOption = boolean | ((request: never) => unknown) | null;
export type PreloadOption = boolean | readonly string[] | ((request: never) => unknown) | null;

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface NamedConfiguration extends Included<typeof Groups> {}

export class NamedConfiguration extends Configuration {
  static {
    include(this, Groups);
  }

  readonly name: string;
  readonly groupsRegistry: Registry<Group>;
  memoize: MemoizeOption;
  preload: PreloadOption;
  envKey: string;
  strict: boolean | string | null;
  actorLimit: number | false | null;
  cloudPath: string | null;

  /** @internal */
  private _version: AtomicFixnum;
  /** @internal */
  private _instrumenter: Instrumenter | null;
  /** @internal */
  private _cloud: boolean;
  /** @internal */
  private _cloudOptions: NamedCloudOptions;
  /** @internal */
  private _resolvedCloudOptions: NamedCloudOptions | null;
  /** @internal */
  private _warnedMissingCloudToken: boolean;
  /** @internal */
  private _cloudMemory: SharedMemory | null;
  /** @internal */
  private _cloudMemoryVersion: number | null;
  /** @internal */
  private _cloudMemoryLock: Mutex;

  get instrumenter(): Instrumenter | null {
    return this._instrumenter;
  }

  constructor(name: string) {
    super();
    this.name = name;
    this.groupsRegistry = new Registry<Group>();
    this._version = new AtomicFixnum(0);
    this.memoize = null;
    this.preload = null;
    this.envKey = `flipper_${name}`;
    this.strict = null;
    this.actorLimit = null;
    this.cloudPath = null;
    this._instrumenter = null;
    this._cloud = false;
    this._cloudOptions = {};
    this._resolvedCloudOptions = null;
    this._warnedMissingCloudToken = false;
    this._cloudMemory = null;
    this._cloudMemoryVersion = null;
    this._cloudMemoryLock = new Mutex();
    this._default = () => this.localInstance();
  }

  override named(..._args: unknown[]): never {
    throw new InvalidConfigurationValue("Named Flipper instances cannot be nested");
  }

  override default(): DSL;
  override default(block: () => DSL): () => DSL;
  override default(block?: () => DSL): DSL | (() => DSL) {
    if (block) {
      this._cloud = false;
      this._cloudOptions = {};
      this._resolvedCloudOptions = null;
      this.cloudPath = null;
      return super.default(block);
    } else {
      const instance = super.default();
      if (!TopLevel.Flipper!.claimInstanceOwner(instance, this)) {
        throw new InvalidConfigurationValue(
          `Named instance ${rbInspect(stringToSym(this.name))} must return a Flipper DSL`,
        );
      }

      return instance;
    }
  }

  get version(): number {
    return this._version.value;
  }

  set instrumenter(instrumenter: Instrumenter | null) {
    this._instrumenter = instrumenter;
    this.changedBang();
  }

  cloud(options: NamedCloudOptions = {}): this {
    options = { ...options };
    if (Object.hasOwn(options, "localAdapter")) {
      throw new InvalidConfigurationValue(
        "Use the named adapter configuration instead of :local_adapter",
      );
    }

    if (Object.hasOwn(options, "path")) {
      this.cloudPath = options.path ?? null;
      delete options.path;
    }
    if (Object.hasOwn(options, "instrumenter")) {
      this.instrumenter = options.instrumenter ?? null;
      delete options.instrumenter;
    }
    this._cloud = true;
    this._cloudOptions = options;
    this._resolvedCloudOptions = null;
    this._default = () => {
      const resolved = this.resolveCloudCredentials();
      if (!resolved) {
        this.warnMissingCloudToken();
        return this.localInstance();
      }

      rbRequireLoaded("flipper/cloud");
      return TopLevel.Flipper!.Cloud!.new({
        ...resolved,
        instrumenter: this.instrumenter ?? Noop,
        ...this.cloudAdapterOptions(),
      });
    };
    this.changedBang();
    return this;
  }

  isCloud(): boolean {
    return this._cloud;
  }

  resolveCloudCredentials(credentials: CloudCredentials = {}): NamedCloudOptions | null {
    if (this._resolvedCloudOptions) return this._resolvedCloudOptions;

    const prefix = `FLIPPER_CLOUD_${this.name.toUpperCase()}`;
    const token = this.cloudValue("token", credentials, env[`${prefix}_TOKEN`] ?? null);
    const syncSecret = this.cloudValue(
      "syncSecret",
      credentials,
      env[`${prefix}_SYNC_SECRET`] ?? null,
    );

    if (token == null || token === "") return null;

    const resolved = { ...this._cloudOptions, token, syncSecret };
    if (Object.keys(credentials).length > 0) this._resolvedCloudOptions = resolved;
    return resolved;
  }

  cloudWebhookPath(): string | null {
    if (!(this.isCloud() && this.cloudPath != null)) return null;

    const credentials = this.resolveCloudCredentials();
    if (!credentials) return null;

    const syncSecret = credentials.syncSecret;
    if (syncSecret == null || syncSecret === false || syncSecret === "") return null;

    return this.cloudPath;
  }

  inheritTrailsConfiguration(flipper: {
    memoize: MemoizeOption;
    strict: boolean | string | null;
    actorLimit: number | false | null;
    instrumenter: Instrumenter | null;
  }): this {
    this.memoize ??= flipper.memoize;
    this.preload ??= false;
    this.strict ??= flipper.strict;
    this.actorLimit ??= flipper.actorLimit;
    if (this._instrumenter == null) this.instrumenter = flipper.instrumenter;
    return this;
  }

  /** @internal */
  private localInstance(): DSL {
    return TopLevel.Flipper!.new(this.adapter(), { instrumenter: this.instrumenter ?? Noop });
  }

  /** @internal */
  private cloudAdapterOptions(): ConfigurationOptions {
    if (!TopLevel.Flipper!.Cloud!.isMemoryReads()) return { localAdapter: this.adapter() };

    return { memory: this.cloudMemory(), adapterBuilder: this };
  }

  /** @internal */
  private cloudMemory(): SharedMemory {
    return this._cloudMemoryLock.synchronize(() => {
      const current = this.version;
      if (this._cloudMemory == null || this._cloudMemoryVersion !== current) {
        this._cloudMemory = new TopLevel.Flipper!.Cloud!.SharedMemory();
        this._cloudMemoryVersion = current;
      }
      return this._cloudMemory;
    }) as SharedMemory;
  }

  /** @internal */
  private warnMissingCloudToken(): void {
    if (this._warnedMissingCloudToken) return;

    this._warnedMissingCloudToken = true;
    warn(
      `Flipper named instance ${rbInspect(stringToSym(this.name))} is configured for Cloud but has no ` +
        `token (FLIPPER_CLOUD_${this.name.toUpperCase()}_TOKEN or flipper.${this.name}.cloud_token ` +
        "credentials), so it is using its local adapter and not syncing with Cloud.",
    );
  }

  /** @internal */
  private cloudValue<K extends keyof CloudCredentials>(
    key: K,
    credentials: CloudCredentials,
    envValue: string | null,
  ): CloudCredentials[K] {
    if (Object.hasOwn(this._cloudOptions, key)) {
      return this._cloudOptions[key];
    }

    const credentialValue = credentials[key];
    if (credentialValue != null) return credentialValue;

    return envValue;
  }

  /** @internal */
  protected override changedBang(): void {
    this._version.increment();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => NamedConfiguration, null, "Flipper::NamedConfiguration"]]);
