import "../constants.active-record.generated.js";
import { ActiveRecordError, RecordNotUnique, type Relation } from "@blazetrails/activerecord";
import { Nodes } from "@blazetrails/arel";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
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
import { Feature as FlipperFeature } from "../feature.js";
import { Flipper } from "../flipper.js";
import { SyncVersion } from "../sync-version.js";
import { Typecast } from "../typecast.js";
import { Feature } from "./active-record/feature.js";
import { Gate } from "./active-record/gate.js";
import { Model } from "./active-record/model.js";

type Connection = Parameters<Parameters<typeof Model.withConnection>[0]>[0];
type ValidatorClass = Parameters<typeof Model.validatesWith>[0];
type DefaultValidator = { options: Record<string, unknown>; attributes?: readonly string[] };
type GateRow = [key: string | null, value: string | null];

export interface ActiveRecordOptions {
  name?: string;
  featureClass?: typeof Feature;
  gateClass?: typeof Gate;
  tablePrefix?: string | null;
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface ActiveRecord extends Adapter {}

export class ActiveRecord {
  declare static defaultConfig: AdapterClassMethods["defaultConfig"];

  static readonly Model: typeof Model = Model;
  static readonly Feature: typeof Feature = Feature;
  static readonly Gate: typeof Gate = Gate;

  static {
    include(this, Adapter);
  }

  static readonly VALUE_TO_TEXT_WARNING = `        Your database needs to be migrated to use the latest Flipper features.
        Run \`trails generate flipper:update\` and \`trails db:migrate\`.
`;

  static readonly SYNC_VERSION_GATE_KEY = "sync_version";

  /** @internal */
  private _featureClass: typeof Feature;
  /** @internal */
  private _gateClass: typeof Gate;
  /** @internal */
  private _warnedAboutValueNotText?: boolean;

  constructor(options: ActiveRecordOptions = {}) {
    this._name = Object.hasOwn(options, "name") ? options.name : "active_record";
    const tablePrefix = options.tablePrefix;
    this._featureClass = Object.hasOwn(options, "featureClass")
      ? options.featureClass!
      : this.modelClass(Feature, tablePrefix, "flipper_features");
    this._gateClass = Object.hasOwn(options, "gateClass")
      ? options.gateClass!
      : this.modelClass(Gate, tablePrefix, "flipper_gates");
  }

  /** @missingRailsCall to_set — PERMANENT */
  async features(): Promise<globalThis.Set<string>> {
    return await this.withConnection(
      this._featureClass,
      async () => new Set((await this._featureClass.distinct().pluck("key")) as string[]),
    );
  }

  async add(feature: AdapterFeature): Promise<boolean> {
    this.ensureNotReservedKeyBang(feature);
    await this.withWriteConnection(this._featureClass, async () => {
      await this._featureClass.transaction(
        async () => {
          try {
            if (!(await this._featureClass.where({ key: feature.key }).isExists())) {
              await this._featureClass.createBang({ key: feature.key });
            }
          } catch (e) {
            if (!(e instanceof RecordNotUnique)) throw e;
          }
        },
        { requiresNew: true },
      );
    });

    return true;
  }

  async remove(feature: AdapterFeature): Promise<boolean> {
    await this.withWriteConnection(this._featureClass, async () => {
      await this._featureClass.transaction(async () => {
        await this._featureClass.where({ key: feature.key }).destroyAll();
        if (!Flipper.isReservedKey(feature.key)) await this.clear(feature);
      });
    });
    return true;
  }

  async clear(feature: AdapterFeature): Promise<boolean> {
    this.ensureNotReservedKeyBang(feature);
    await this.withWriteConnection(this._gateClass, async () => {
      await this._gateClass.where({ feature_key: feature.key }).destroyAll();
    });
    return true;
  }

  async get(feature: AdapterFeature): Promise<GatesHash> {
    const gates = (await this.withConnection(
      this._gateClass,
      async () => await this._gateClass.where({ feature_key: feature.key }).pluck("key", "value"),
    )) as GateRow[];
    return this.resultForGates(feature, gates);
  }

  async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    return await this.withConnection(this._gateClass, async () => {
      const gates = (await this._gateClass
        .where({ feature_key: features.map((feature) => feature.key) })
        .pluck("feature_key", "key", "value")) as [string, ...GateRow][];
      const groupedGates = gates.reduce<Record<string, GateRow[]>>(
        (hash, [featureKey, key, value]) => {
          if (!Object.hasOwn(hash, featureKey)) hashAset(hash, featureKey, []);
          hash[featureKey].push([key, value]);
          return hash;
        },
        {},
      );

      const result: Record<string, GatesHash> = {};
      for (const feature of features) {
        hashAset(
          result,
          feature.key,
          this.resultForGates(feature, hashAref(groupedGates, feature.key) as GateRow[] | null),
        );
      }
      return result;
    });
  }

  /** @missingRailsCall order:map,constructor — PERMANENT */
  async getAll(_kwargs: Record<string, unknown> = {}): Promise<Record<string, GatesHash>> {
    return await this.withConnection(this._featureClass, async (connection) => {
      const featuresTable = this._featureClass.arelTable;
      const gatesTable = this._gateClass.arelTable;
      const rowsQuery = featuresTable
        .join(gatesTable, Nodes.OuterJoin)
        .on(featuresTable.get("key").eq(gatesTable.get("feature_key")))
        .project(
          featuresTable.get("key").as("feature_key"),
          gatesTable.get("key"),
          gatesTable.get("value"),
        );
      const gates = (await connection.selectRows(rowsQuery)) as [string, ...GateRow][];

      const groupedGates = gates.reduce<Record<string, GateRow[]>>(
        (hash, [featureKey, key, value]) => {
          if (!Object.hasOwn(hash, featureKey)) hashAset(hash, featureKey, []);
          hash[featureKey].push([key, value]);
          return hash;
        },
        {},
      );

      const result: Record<string, GatesHash> = {};
      const features = Object.keys(groupedGates).map((key) => new FlipperFeature(key, this));
      for (const feature of features) {
        hashAset(result, feature.key, this.resultForGates(feature, groupedGates[feature.key]));
      }
      return result;
    });
  }

  async syncVersion(): Promise<SyncVersion | null> {
    const value = await this.withConnection(
      this._gateClass,
      async () => (await this.syncVersionScope().pluck("value"))[0] ?? null,
    );
    return SyncVersion.parse(value);
  }

  async setSyncVersion(version: SyncVersion | null): Promise<void> {
    await this.withWriteConnection(this._gateClass, async () => {
      await this._gateClass.transaction(
        async () => {
          await this.syncVersionScope().deleteAll();
          try {
            await this._gateClass.createBang({}, (g) => {
              g.feature_key = SyncVersion.KEY;
              g.key = ActiveRecord.SYNC_VERSION_GATE_KEY;
              g.value = rbObjAsString(version);
            });
          } catch (e) {
            if (!(e instanceof RecordNotUnique)) throw e;
          }
        },
        { requiresNew: true },
      );
    });
  }

  async enable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    this.ensureNotReservedKeyBang(feature);
    switch (gate.dataType) {
      case "boolean":
        await this.set(feature, gate, thing, { clear: true });
        break;
      case "integer":
        await this.set(feature, gate, thing);
        break;
      case "json":
        await this.set(feature, gate, thing, { json: true });
        break;
      case "set":
        await this.enableMulti(feature, gate, thing);
        break;
      default:
        this.unsupportedDataType(gate.dataType);
    }

    return true;
  }

  async disable(feature: AdapterFeature, gate: AdapterGate, thing: AdapterThing): Promise<boolean> {
    this.ensureNotReservedKeyBang(feature);
    switch (gate.dataType) {
      case "boolean":
        await this.clear(feature);
        break;
      case "integer":
        await this.set(feature, gate, thing);
        break;
      case "json":
        await this.withWriteConnection(this._gateClass, async () => {
          await this.delete(feature, gate);
        });
        break;
      case "set":
        await this.withWriteConnection(this._gateClass, async () => {
          await this._gateClass
            .where({ feature_key: feature.key, key: gate.key, value: thing.value })
            .destroyAll();
        });
        break;
      default:
        this.unsupportedDataType(gate.dataType);
    }

    return true;
  }

  unsupportedDataType(dataType: string): never {
    throw new RuntimeError(`${dataType} is not supported by this adapter`);
  }

  /** @internal */
  private syncVersionScope(): Relation<Gate> {
    return this._gateClass.where({
      feature_key: SyncVersion.KEY,
      key: ActiveRecord.SYNC_VERSION_GATE_KEY,
    });
  }

  /** @internal */
  private modelClass<T extends typeof Model>(
    defaultClass: T,
    tablePrefix: string | null | undefined,
    tableName: string,
  ): T {
    if (tablePrefix == null) return defaultClass;

    return class extends Model {
      static {
        this.tableName = `${tablePrefix}${tableName}`;

        const validators = Model.validators();
        for (const validator of defaultClass
          .validators()
          .filter((validator) => !validators.includes(validator))) {
          const { options, attributes } = validator as DefaultValidator;
          this.validatesWith(validator.constructor as ValidatorClass, {
            ...options,
            attributes,
          });
        }
      }
    } as unknown as T;
  }

  /** @internal */
  private async set(
    feature: AdapterFeature,
    gate: AdapterGate,
    thing: AdapterThing,
    options: { clear?: boolean; json?: boolean } = {},
  ): Promise<null> {
    const clearFeature = Object.hasOwn(options, "clear") ? options.clear : false;
    const jsonFeature = Object.hasOwn(options, "json") ? options.json : false;

    if (jsonFeature && (await this.isValueNotText())) {
      throw new RuntimeError(ActiveRecord.VALUE_TO_TEXT_WARNING);
    }

    await this.withWriteConnection(this._gateClass, async () => {
      await this._gateClass.transaction(
        async () => {
          if (clearFeature) await this.clear(feature);
          await this.delete(feature, gate);
          try {
            await this._gateClass.createBang({}, (g) => {
              g.feature_key = feature.key;
              g.key = gate.key;
              g.value = jsonFeature ? Typecast.toJSON(thing.value) : rbObjAsString(thing.value);
            });
          } catch (e) {
            if (!(e instanceof RecordNotUnique)) throw e;
          }
        },
        { requiresNew: true },
      );
    });

    return null;
  }

  /** @internal */
  private async delete(feature: AdapterFeature, gate: AdapterGate): Promise<Gate[]> {
    return await this._gateClass.where({ feature_key: feature.key, key: gate.key }).destroyAll();
  }

  /** @internal */
  private async enableMulti(
    feature: AdapterFeature,
    gate: AdapterGate,
    thing: AdapterThing,
  ): Promise<null> {
    await this.withWriteConnection(this._gateClass, async (connection) => {
      try {
        await connection.transaction(
          async () => {
            await this._gateClass.createBang({}, (g) => {
              g.feature_key = feature.key;
              g.key = gate.key;
              g.value = rbObjAsString(thing.value);
            });
          },
          { requiresNew: true },
        );
      } catch (e) {
        if (!(e instanceof RecordNotUnique)) throw e;
      }
    });

    return null;
  }

  /** @internal */
  private resultForGates(
    feature: AdapterFeature,
    gates: readonly GateRow[] | null | undefined,
  ): GatesHash {
    let valuesByKey: Record<string, (string | null)[]> | null = null;
    for (const [key, value] of gates ?? []) {
      if (key == null) continue;
      valuesByKey ??= {};
      if (!Object.hasOwn(valuesByKey, key)) hashAset(valuesByKey, key, []);
      valuesByKey[key].push(value);
    }

    const result: GatesHash = {};
    for (const gate of (feature as FlipperFeature).gates) {
      const values = valuesByKey && (hashAref(valuesByKey, gate.key) as (string | null)[] | null);
      switch (gate.dataType) {
        case "boolean":
        case "integer":
          result[gate.key] = values?.[0] ?? null;
          break;
        case "json":
          result[gate.key] = values ? Typecast.fromJson(values[0]) : null;
          break;
        case "set":
          result[gate.key] = values ? new globalThis.Set(values) : new Set();
          break;
        default:
          this.unsupportedDataType(gate.dataType);
      }
    }
    return result;
  }

  /**
   * @inventedArm columnsHash — PERMANENT
   * @internal
   */
  private async isValueNotText(): Promise<boolean | null> {
    try {
      return await this.withConnection(this._gateClass, async (connection) => {
        await connection.schemaCache.columnsHash(this._gateClass.tableName!);
        return this._gateClass.columnForAttribute("value").type !== "text";
      });
    } catch (error) {
      if (!(error instanceof ActiveRecordError)) throw error;
      warn(
        `${error.message}. You likely need to run \`trails g flipper:active-record\` and/or \`trails db:migrate\`.`,
      );
      return null;
    }
  }

  /** @internal */
  private async withConnection<T>(
    model: typeof Model = this._featureClass,
    block: (connection: Connection) => Promise<T>,
  ): Promise<T> {
    if (!this.isWarnedAboutValueNotText() && (await this.isValueNotText())) {
      warn(ActiveRecord.VALUE_TO_TEXT_WARNING);
    }
    return await model.connectionPool().withConnection(block);
  }

  /** @internal */
  private async withWriteConnection<T>(
    model: typeof Model = this._featureClass,
    block: (connection: Connection) => Promise<T>,
  ): Promise<T> {
    if (rbObjRespondTo(model, "connectionClassForSelf")) {
      const connectionClass = model.connectionClassForSelf();

      if (
        rbObjRespondTo(connectionClass, "isConnectionClass") &&
        connectionClass.isConnectionClass()
      ) {
        return await connectionClass.connectedTo({ role: "writing" }, async () => {
          return await this.withConnection(model, block);
        });
      } else {
        return await this.withConnection(model, block);
      }
    } else {
      return await this.withConnection(model, block);
    }
  }

  /** @internal */
  private isWarnedAboutValueNotText(): boolean {
    if (this._warnedAboutValueNotText !== undefined) return this._warnedAboutValueNotText;

    this._warnedAboutValueNotText = true;
    return false;
  }
}

constSet(Flipper.Adapters, "ActiveRecord", ActiveRecord);

Flipper.configure((config) => {
  config.adapter(() => new ActiveRecord());
});
