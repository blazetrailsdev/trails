import "../constants.redis.generated.js";
import { type PipelinedConnection, Redis as RedisClient } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { constSet, include, type Included, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Set } from "@blazetrails/ruby-compat/set";
import {
  Adapter,
  type AdapterClassMethods,
  type AdapterFeature,
  type AdapterGate,
  type AdapterThing,
  type GatesHash,
} from "../adapter.js";
import { Feature } from "../feature.js";
import { Flipper } from "../flipper.js";
import { SyncVersion } from "../sync-version.js";
import { Typecast } from "../typecast.js";
import { RedisShared, type RedisClient as Client } from "./redis-shared/methods.js";

export interface Redis extends Adapter, Included<typeof RedisShared> {}

export class Redis {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static {
    include(this, Adapter);
    include(this, RedisShared);
  }

  readonly keyPrefix: string | null;

  /** @internal */
  _client: Client;
  /** @internal */
  private _saddReturnsBoolean: boolean;

  featuresKey(): string {
    return `${this.keyPrefix ?? ""}flipper_features`;
  }

  keyFor(featureName: string): string {
    return `${this.keyPrefix ?? ""}${featureName}`;
  }

  /** @missingRailsCall with_connection — PERMANENT */
  constructor(client: Client, { keyPrefix = null }: { keyPrefix?: string | null } = {}) {
    this._client = client;
    this.keyPrefix = keyPrefix;
    const klass = RedisClient as typeof RedisClient & { saddReturnsBoolean?: boolean };
    this._saddReturnsBoolean =
      rbObjRespondTo(klass, "saddReturnsBoolean") && klass.saddReturnsBoolean === true;
  }

  async features(): Promise<globalThis.Set<string>> {
    return await this.readFeatureKeys();
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    this.ensureNotReservedKeyBang(feature);
    if (this.isRedisSaddReturnsBoolean()) {
      await this.withConnection((conn) => conn.isSadd(this.featuresKey(), feature.key));
    } else {
      await this.withConnection((conn) => conn.sadd(this.featuresKey(), feature.key));
    }
    return true;
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    if (this.isRedisSaddReturnsBoolean()) {
      await this.withConnection((conn) => conn.isSrem(this.featuresKey(), feature.key));
    } else {
      await this.withConnection((conn) => conn.srem(this.featuresKey(), feature.key));
    }
    if (!this.isReservedKey(feature)) {
      await this.withConnection((conn) => conn.del(this.keyFor(feature.key)));
    }
    return true;
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    this.ensureNotReservedKeyBang(feature);
    await this.withConnection((conn) => conn.del(this.keyFor(feature.key)));
    return true;
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    const doc = await this.docFor(feature);
    return this.resultForFeature(feature as Feature, doc);
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    return await this.readManyFeatures(features as readonly Feature[]);
  }

  async getAll(_kwargs: Record<string, unknown> = {}): Promise<Record<string, GatesHash>> {
    const features = [...(await this.readFeatureKeys())].map((key) => new Feature(key, this));
    return await this.readManyFeatures(features);
  }

  async syncVersion(): Promise<SyncVersion | null> {
    return SyncVersion.parse(await this.withConnection((conn) => conn.get(this.syncVersionKey())));
  }

  async setSyncVersion(version: SyncVersion | null): Promise<void> {
    await this.withConnection((conn) => conn.set(this.syncVersionKey(), rbObjAsString(version)));
  }

  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    this.ensureNotReservedKeyBang(feature);
    const featureKey = this.keyFor(feature.key);
    switch (gate.dataType) {
      case "boolean":
        await this.clear(feature);
        await this.withConnection((conn) =>
          conn.hset(featureKey, gate.key, rbObjAsString(thing.value)),
        );
        break;
      case "integer":
        await this.withConnection((conn) =>
          conn.hset(featureKey, gate.key, rbObjAsString(thing.value)),
        );
        break;
      case "set":
        await this.withConnection((conn) => conn.hset(featureKey, this.toField(gate, thing), 1));
        break;
      case "json":
        await this.withConnection((conn) =>
          conn.hset(featureKey, gate.key, Typecast.toJSON(thing.value)),
        );
        break;
      default:
        this.unsupportedDataType(gate.dataType);
    }

    return true;
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    this.ensureNotReservedKeyBang(feature);
    const featureKey = this.keyFor(feature.key);
    switch (gate.dataType) {
      case "boolean":
        await this.withConnection((conn) => conn.del(featureKey));
        break;
      case "integer":
        await this.withConnection((conn) =>
          conn.hset(featureKey, gate.key, rbObjAsString(thing.value)),
        );
        break;
      case "set":
        await this.withConnection((conn) => conn.hdel(featureKey, this.toField(gate, thing)));
        break;
      case "json":
        await this.withConnection((conn) => conn.hdel(featureKey, gate.key));
        break;
      default:
        this.unsupportedDataType(gate.dataType);
    }

    return true;
  }

  /** @internal */
  private isReservedKey(feature: AdapterFeature): boolean {
    return Flipper.isReservedKey(feature.key) || this.keyFor(feature.key) === this.featuresKey();
  }

  /** @internal */
  ensureNotReservedKeyBang(feature: AdapterFeature): void {
    rbCallSuper(this, Redis.prototype.ensureNotReservedKeyBang, feature);
    if (this.keyFor(feature.key) !== this.featuresKey()) return;

    throw new ArgumentError(
      `${rbInspect(feature.key)} is reserved by the Redis adapter and cannot be used as a feature name`,
    );
  }

  /** @internal */
  private syncVersionKey(): string {
    return this.keyFor(SyncVersion.KEY);
  }

  /** @internal */
  private isRedisSaddReturnsBoolean(): boolean {
    return this._saddReturnsBoolean;
  }

  /** @internal */
  private async readManyFeatures(features: readonly Feature[]): Promise<Record<string, GatesHash>> {
    const docs = await this.docsFor(features);
    const result: Record<string, GatesHash> = {};
    features.forEach((feature, i) => {
      hashAset(result, feature.key, this.resultForFeature(feature, docs[i]));
    });
    return result;
  }

  /**
   * @internal
   * @missingRailsCall to_set — PERMANENT
   */
  private async readFeatureKeys(): Promise<Set<string>> {
    return (await this.withConnection(
      async (conn) => new Set(await conn.smembers(this.featuresKey())),
    )) as Set<string>;
  }

  /** @internal */
  private docFor(feature: AdapterFeature): Promise<Record<string, string>>;
  private docFor(feature: AdapterFeature, options: { pipeline: PipelinedConnection }): unknown;
  private docFor(
    feature: AdapterFeature,
    { pipeline = null }: { pipeline?: PipelinedConnection | null } = {},
  ): unknown {
    if (pipeline) {
      return pipeline.hgetall(this.keyFor(feature.key));
    } else {
      return this.withConnection((conn) => conn.hgetall(this.keyFor(feature.key)));
    }
  }

  /** @internal */
  private async docsFor(features: readonly AdapterFeature[]): Promise<Record<string, string>[]> {
    return (await this.withConnection((conn) =>
      conn.pipelined((pipeline) => {
        for (const feature of features) {
          this.docFor(feature, { pipeline });
        }
      }),
    )) as Record<string, string>[];
  }

  /** @internal */
  private resultForFeature(feature: Feature, doc: Record<string, string>): GatesHash {
    const result: GatesHash = {};
    const fields = Object.keys(doc);

    for (const gate of feature.gates) {
      switch (gate.dataType) {
        case "boolean":
        case "integer":
          result[gate.key] = doc[gate.key] ?? null;
          break;
        case "set":
          result[gate.key] = this.fieldsToGateValue(fields, gate);
          break;
        case "json": {
          const value = doc[gate.key];
          result[gate.key] = Typecast.fromJson(value);
          break;
        }
        default:
          this.unsupportedDataType(gate.dataType);
      }
    }

    return result;
  }

  /** @internal */
  private toField(gate: AdapterGate, thing: AdapterThing): string {
    return `${gate.key}/${rbObjAsString(thing.value)}`;
  }

  /** @internal */
  private fieldsToGateValue(fields: readonly string[], gate: AdapterGate): Set<string> {
    const regex = new RegExp(`^${regexpEscape(gate.key)}/`, "m");
    const keys = fields.filter((field) => regex.test(field));
    const values = keys.map((key) => key.slice(key.indexOf("/") + 1));
    return new Set(values);
  }

  /** @internal */
  private unsupportedDataType(dataType: string): never {
    throw new RuntimeError(`${dataType} is not supported by this adapter`);
  }
}

constSet(Flipper.Adapters, "Redis", Redis);

Flipper.configure((config) => {
  config.adapter(() => {
    const client = new RedisClient({
      url: ENV["FLIPPER_REDIS_URL"] ?? ENV["REDIS_URL"] ?? "redis://localhost:6379",
    });
    return new Redis(client);
  });
});
