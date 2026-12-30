import { Delegator } from "@blazetrails/ruby-compat/delegate";
import { File } from "@blazetrails/ruby-compat/file";
import { classModule, constSet, extend, type Extended } from "@blazetrails/ruby-compat/include";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { rbObjAsString, rbObjId, TopLevel } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Actor } from "./actor.js";
import { AdapterBuilder } from "./adapter-builder.js";
import { Adapter, type AdapterSource } from "./adapter.js";
import { ActorLimit } from "./adapters/actor-limit.js";
import { Instrumented } from "./adapters/instrumented.js";
import { Memoizable } from "./adapters/memoizable.js";
import { Memory as MemoryAdapter } from "./adapters/memory.js";
import { Strict } from "./adapters/strict.js";
import { Sync } from "./adapters/sync.js";
import { Wrapper } from "./adapters/wrapper.js";
import { Configuration } from "./configuration.js";
import { DSL, type DSLOptions, type InstanceOwner } from "./dsl.js";
import {
  DuplicateGroup,
  Error,
  GateNotFound,
  InvalidConfigurationValue,
  InvalidNamedInstanceName,
  NamedInstanceNotFound,
  ReservedKeyError,
} from "./errors.js";
import { Export } from "./export.js";
import { Exporter } from "./exporter.js";
import { Export as JsonExport, InvalidError, JsonError } from "./exporters/json/export.js";
import { V1 } from "./exporters/json/v1.js";
import type { Constant } from "./expression/constant.js";
import { Expression } from "./expression.js";
import { All } from "./expressions/all.js";
import { Any } from "./expressions/any.js";
import { Boolean } from "./expressions/boolean.js";
import { Comparable } from "./expressions/comparable.js";
import { Equal } from "./expressions/equal.js";
import { FeatureEnabled } from "./expressions/feature-enabled.js";
import { GreaterThanOrEqualTo } from "./expressions/greater-than-or-equal-to.js";
import { GreaterThan } from "./expressions/greater-than.js";
import { LessThanOrEqualTo } from "./expressions/less-than-or-equal-to.js";
import { LessThan } from "./expressions/less-than.js";
import { NotEqual } from "./expressions/not-equal.js";
import { Now } from "./expressions/now.js";
import { Number } from "./expressions/number.js";
import { PercentageOfActors as PercentageOfActorsExpression } from "./expressions/percentage-of-actors.js";
import { Percentage as PercentageExpression } from "./expressions/percentage.js";
import { Property } from "./expressions/property.js";
import { Random } from "./expressions/random.js";
import { SemVer } from "./expressions/sem-ver.js";
import { String } from "./expressions/string.js";
import { Time } from "./expressions/time.js";
import { FeatureCheckContext } from "./feature-check-context.js";
import { Feature } from "./feature.js";
import { GateValues } from "./gate-values.js";
import { Gate } from "./gate.js";
import { Actor as ActorGate } from "./gates/actor.js";
import { Boolean as BooleanGate } from "./gates/boolean.js";
import { Expression as ExpressionGate } from "./gates/expression.js";
import { Group as GroupGate } from "./gates/group.js";
import { PercentageOfActors as PercentageOfActorsGate } from "./gates/percentage-of-actors.js";
import { PercentageOfTime as PercentageOfTimeGate } from "./gates/percentage-of-time.js";
import { Groups } from "./groups.js";
import { Identifier } from "./identifier.js";
import { Memory } from "./instrumenters/memory.js";
import { Noop } from "./instrumenters/noop.js";
import { METADATA } from "./metadata.js";
import { Registry } from "./registry.js";
import { SemVer as FlipperSemVer } from "./sem-ver.js";
import { Gzip } from "./serializers/gzip.js";
import { Json } from "./serializers/json.js";
import { SyncVersion } from "./sync-version.js";
import { Type } from "./type.js";
import { Typecast } from "./typecast.js";
import { Actor as ActorType } from "./types/actor.js";
import { Boolean as BooleanType } from "./types/boolean.js";
import { Group } from "./types/group.js";
import { PercentageOfActors } from "./types/percentage-of-actors.js";
import { PercentageOfTime } from "./types/percentage-of-time.js";
import { Percentage } from "./types/percentage.js";
import {
  isDeprecatedRubyVersion,
  NEXT_REQUIRED_RAILS_VERSION,
  NEXT_REQUIRED_RUBY_VERSION,
  REQUIRED_RAILS_VERSION,
  REQUIRED_RUBY_VERSION,
  VERSION,
} from "./version.js";

export class Flipper {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION: typeof VERSION = VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly REQUIRED_RUBY_VERSION: typeof REQUIRED_RUBY_VERSION = REQUIRED_RUBY_VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly NEXT_REQUIRED_RUBY_VERSION: typeof NEXT_REQUIRED_RUBY_VERSION =
    NEXT_REQUIRED_RUBY_VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly REQUIRED_RAILS_VERSION: typeof REQUIRED_RAILS_VERSION = REQUIRED_RAILS_VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly NEXT_REQUIRED_RAILS_VERSION: typeof NEXT_REQUIRED_RAILS_VERSION =
    NEXT_REQUIRED_RAILS_VERSION;
  /** @noRailsEquivalent PERMANENT */
  static readonly METADATA: typeof METADATA = METADATA;

  static readonly Error: typeof Error = Error;
  static readonly GateNotFound: typeof GateNotFound = GateNotFound;
  static readonly ReservedKeyError: typeof ReservedKeyError = ReservedKeyError;
  static readonly DuplicateGroup: typeof DuplicateGroup = DuplicateGroup;
  static readonly NamedInstanceNotFound: typeof NamedInstanceNotFound = NamedInstanceNotFound;
  static readonly InvalidNamedInstanceName: typeof InvalidNamedInstanceName =
    InvalidNamedInstanceName;
  static readonly InvalidConfigurationValue: typeof InvalidConfigurationValue =
    InvalidConfigurationValue;

  declare static register: (name: string, block?: ConstructorParameters<typeof Group>[1]) => Group;
  declare static groups: Extended<typeof Groups>["groups"];
  declare static groupNames: Extended<typeof Groups>["groupNames"];
  declare static unregisterGroups: Extended<typeof Groups>["unregisterGroups"];
  declare static isGroupExists: Extended<typeof Groups>["isGroupExists"];
  declare static group: Extended<typeof Groups>["group"];

  static {
    extend(this, Groups);
  }

  static readonly InstrumentationNamespace = "flipper";

  static readonly RESERVED_KEY_PREFIX = "__flipper";

  /** @internal */
  private static _configuration: Configuration | null = null;
  /** @internal */
  private static _groupsRegistry: Registry<Group> | null = null;

  static isReservedKey(key: unknown): boolean {
    return rbObjAsString(key).startsWith(this.RESERVED_KEY_PREFIX);
  }

  static new(adapter: Adapter, options: DSLOptions = {}): DSL {
    return new DSL(adapter, options);
  }

  static configure<T>(block?: (config: Configuration) => T): T | null {
    return block ? block(this.configuration) : null;
  }

  static get configuration(): Configuration {
    return (this._configuration ??= new Configuration());
  }

  static set configuration(configuration: Configuration | null) {
    this.instance = null;
    Thread.current().set("__flipper_named_instances__", null);
    this._configuration = configuration;
  }

  static get instance(): DSL {
    let flipper = Thread.current().get("flipper_instance") as DSL | null;
    if (flipper == null) {
      flipper = this.configuration.default();
      this.claimInstanceOwner(flipper, Flipper);
      Thread.current().set("flipper_instance", flipper);
    }
    return flipper;
  }

  static set instance(flipper: DSL | null) {
    if (flipper) this.claimInstanceOwner(flipper, Flipper);
    Thread.current().set("flipper_instance", flipper);
  }

  static async isEnabled(name: string, ...args: unknown[]): Promise<boolean> {
    return await this.instance.isEnabled(name, ...args);
  }

  static async enable(name: string, ...args: [thing?: unknown]): Promise<boolean> {
    return await this.instance.enable(name, ...args);
  }

  static async disable(name: string, ...args: [thing?: unknown]): Promise<boolean> {
    return await this.instance.disable(name, ...args);
  }

  static async enableExpression(name: string, expression: unknown): Promise<boolean> {
    return await this.instance.enableExpression(name, expression);
  }

  static async disableExpression(name: string): Promise<boolean> {
    return await this.instance.disableExpression(name);
  }

  static async expression(name: string): Promise<Expression | Constant | null> {
    return await this.instance.expression(name);
  }

  static async addExpression(name: string, expression: unknown): Promise<boolean> {
    return await this.instance.addExpression(name, expression);
  }

  static async removeExpression(name: string, expression: unknown): Promise<boolean | null> {
    return await this.instance.removeExpression(name, expression);
  }

  static async enableActor(name: string, actor: unknown): Promise<boolean> {
    return await this.instance.enableActor(name, actor);
  }

  static async disableActor(name: string, actor: unknown): Promise<boolean> {
    return await this.instance.disableActor(name, actor);
  }

  static async enableGroup(name: string, group: unknown): Promise<boolean> {
    return await this.instance.enableGroup(name, group);
  }

  static async disableGroup(name: string, group: unknown): Promise<boolean> {
    return await this.instance.disableGroup(name, group);
  }

  static async enablePercentageOfActors(name: string, percentage: unknown): Promise<boolean> {
    return await this.instance.enablePercentageOfActors(name, percentage);
  }

  static async disablePercentageOfActors(name: string): Promise<boolean> {
    return await this.instance.disablePercentageOfActors(name);
  }

  static async enablePercentageOfTime(name: string, percentage: unknown): Promise<boolean> {
    return await this.instance.enablePercentageOfTime(name, percentage);
  }

  static async disablePercentageOfTime(name: string): Promise<boolean> {
    return await this.instance.disablePercentageOfTime(name);
  }

  static async features(): Promise<Set<Feature>> {
    return await this.instance.features();
  }

  static feature(name: string): Feature {
    return this.instance.feature(name);
  }

  /** @noRailsEquivalent PERMANENT */
  static get(name: string): Feature {
    return this.instance.get(name);
  }

  static async preload(names: readonly string[]): Promise<Feature[]> {
    return await this.instance.preload(names);
  }

  static async preloadAll(): Promise<Feature[]> {
    return await this.instance.preloadAll();
  }

  static get adapter(): Adapter {
    return this.instance.adapter;
  }

  static adapterStack(): string {
    return this.instance.adapterStack();
  }

  static async add(name: string): Promise<boolean> {
    return await this.instance.add(name);
  }

  static async isExist(name: string): Promise<boolean> {
    return await this.instance.isExist(name);
  }

  static async remove(name: string): Promise<boolean> {
    return await this.instance.remove(name);
  }

  static async import(source: AdapterSource): Promise<boolean> {
    return await this.instance.import(source);
  }

  static async export(options: { format?: string; version?: number } = {}): Promise<Export> {
    return await this.instance.export(options);
  }

  static set memoize(value: boolean) {
    this.instance.memoize = value;
  }

  static isMemoizing(): boolean {
    return this.instance.isMemoizing();
  }

  static isPreload(): boolean {
    return this.instance.isPreload();
  }

  static isReadOnly(): boolean {
    return this.instance.isReadOnly();
  }

  static async sync(): Promise<null> {
    return await this.instance.sync();
  }

  static get syncSecret(): string | null {
    return this.instance.syncSecret;
  }

  static any(...args: unknown[]): Expression {
    return Expression.build({ Any: args.flat(Infinity) }) as Expression;
  }

  static all(...args: unknown[]): Expression {
    return Expression.build({ All: args.flat(Infinity) }) as Expression;
  }

  static constant(value: unknown): Expression | Constant {
    return Expression.build(value);
  }

  static property(name: unknown): Expression {
    return Expression.build({ Property: name }) as Expression;
  }

  static string(value: unknown): Expression {
    return Expression.build({ String: value }) as Expression;
  }

  static number(value: unknown): Expression {
    return Expression.build({ Number: value }) as Expression;
  }

  static boolean(value: unknown): Expression {
    return Expression.build({ Boolean: value }) as Expression;
  }

  static random(max: unknown): Expression {
    return Expression.build({ Random: max }) as Expression;
  }

  static now(): Expression {
    return Expression.build({ Now: [] }) as Expression;
  }

  static time(value: unknown): Expression {
    return Expression.build({ Time: value }) as Expression;
  }

  static semver(value: unknown): Expression {
    return Expression.build({ SemVer: value }) as Expression;
  }

  static featureEnabled(name: unknown): Expression {
    return Expression.build({ FeatureEnabled: name }) as Expression;
  }

  static featureDisabled(name: unknown): Expression {
    return this.featureEnabled(name).eq(false);
  }

  static get groupsRegistry(): Registry<Group> {
    return (this._groupsRegistry ??= new Registry<Group>());
  }

  static set groupsRegistry(registry: Registry<Group> | null) {
    this._groupsRegistry = registry;
  }

  /** @internal */
  private static claimInstanceOwner(instance: unknown, owner: InstanceOwner): boolean {
    const dsl = this.unwrapFlipperDsl(instance);
    if (!dsl) return false;

    dsl.claimInstanceOwner(owner);
    return true;
  }

  /** @internal */
  private static unwrapFlipperDsl(instance: unknown): DSL | null {
    if (instance instanceof DSL) return instance;
    if (!(instance instanceof Delegator)) return null;

    const seen = new Set<number>();
    while (instance instanceof Delegator) {
      if (seen.has(rbObjId(instance))) return null;

      seen.add(rbObjId(instance));
      instance = instance.__getobj__();
    }

    return instance instanceof DSL ? instance : null;
  }

  static readonly Expression: typeof Expression = Expression;
  /** @noRailsEquivalent PERMANENT */
  static readonly Expressions = {
    All,
    Any,
    Boolean,
    Comparable,
    Equal,
    FeatureEnabled,
    GreaterThanOrEqualTo,
    GreaterThan,
    LessThanOrEqualTo,
    LessThan,
    NotEqual,
    Now,
    Number,
    PercentageOfActors: PercentageOfActorsExpression,
    Percentage: PercentageExpression,
    Property,
    Random,
    SemVer,
    String,
    Time,
  };
  /** @noRailsEquivalent PERMANENT */
  static readonly Gates = {
    Actor: ActorGate,
    Boolean: BooleanGate,
    Expression: ExpressionGate,
    Group: GroupGate,
    PercentageOfActors: PercentageOfActorsGate,
    PercentageOfTime: PercentageOfTimeGate,
  };
  /** @noRailsEquivalent PERMANENT */
  static readonly Adapters = {
    ActorLimit,
    Instrumented,
    Memoizable,
    Memory: MemoryAdapter,
    Strict,
    Sync,
    Wrapper,
  };
  /** @noRailsEquivalent PERMANENT */
  static readonly Exporters = { Json: { Export: JsonExport, InvalidError, JsonError, V1 } };
  /** @noRailsEquivalent PERMANENT */
  static readonly Instrumenters = { Memory, Noop };
  /** @noRailsEquivalent PERMANENT */
  static readonly Serializers = { Gzip, Json };

  /** @noRailsEquivalent PERMANENT */
  static readonly Types = {
    Actor: ActorType,
    Boolean: BooleanType,
    Group,
    Percentage,
    PercentageOfActors,
    PercentageOfTime,
  };

  static readonly Actor: typeof Actor = Actor;
  static readonly Adapter: typeof Adapter = Adapter;
  static readonly AdapterBuilder: typeof AdapterBuilder = AdapterBuilder;
  static readonly Configuration: typeof Configuration = Configuration;
  static readonly DSL: typeof DSL = DSL;
  static readonly Export: typeof Export = Export;
  static readonly Exporter: typeof Exporter = Exporter;
  static readonly Feature: typeof Feature = Feature;
  static readonly FeatureCheckContext: typeof FeatureCheckContext = FeatureCheckContext;
  static readonly Gate: typeof Gate = Gate;
  static readonly GateValues: typeof GateValues = GateValues;
  static readonly Groups: typeof Groups = Groups;
  static readonly Identifier: typeof Identifier = Identifier;
  static readonly Registry: typeof Registry = Registry;
  static readonly SemVer: typeof FlipperSemVer = FlipperSemVer;
  static readonly SyncVersion: typeof SyncVersion = SyncVersion;
  static readonly Type: typeof Type = Type;
  static readonly Typecast: typeof Typecast = Typecast;

  static isDeprecatedRubyVersion = isDeprecatedRubyVersion;
}
constSet(TopLevel, "Flipper", Flipper);

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Flipper?: typeof Flipper;
  }
}
