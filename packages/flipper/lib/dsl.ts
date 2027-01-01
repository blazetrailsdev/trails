import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Map } from "@blazetrails/ruby-compat/concurrent/map";
import { keys } from "@blazetrails/ruby-compat/hash";
import type { Extended } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import {
  nameErrMesgReceiver,
  rbObjAsString,
  rbObjRespondTo,
  TopLevel,
} from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import type { Adapter, AdapterSource } from "./adapter.js";
import { Memoizable } from "./adapters/memoizable.js";
import { InvalidConfigurationValue } from "./errors.js";
import type { Export } from "./export.js";
import type { Constant } from "./expression/constant.js";
import type { Expression } from "./expression.js";
import type { FeatureResolver } from "./expressions/feature-enabled.js";
import { Feature, type Instrumenter } from "./feature.js";
import type { Groups } from "./groups.js";
import { Noop } from "./instrumenters/noop.js";
import type { Group } from "./types/group.js";

export interface DSLOptions {
  instrumenter?: Instrumenter;
  memoize?: boolean;
}

export type InstanceOwner = Extended<typeof Groups> & { readonly name: string };

export class DSL {
  readonly adapter: Adapter;
  readonly instrumenter: Instrumenter;
  /** @internal */
  private _groupResolver: Extended<typeof Groups>;
  /** @internal */
  private _featureResolver: FeatureResolver;
  /** @internal */
  private _instanceKey: string | null;
  /** @internal */
  private _memoizedFeatures: Map<string, Feature>;
  /** @internal */
  private _instanceOwner?: InstanceOwner;

  set memoize(value: boolean) {
    if (!rbObjRespondTo(this.adapter, "memoize=")) {
      throw new NoMethodError(
        `undefined method 'memoize=' for ${nameErrMesgReceiver(this.adapter)}`,
      );
    }
    (this.adapter as Memoizable).memoize = value;
  }

  isMemoizing(): boolean {
    return (this.adapter as Memoizable).isMemoizing();
  }

  async import(source: AdapterSource): Promise<boolean> {
    return await this.adapter.import(source);
  }

  async export(options: { format?: string; version?: number } = {}): Promise<Export> {
    return await this.adapter.export(options);
  }

  adapterStack(): string {
    return this.adapter.adapterStack();
  }

  constructor(adapter: Adapter, options: DSLOptions = {}) {
    this.instrumenter = Object.hasOwn(options, "instrumenter") ? options.instrumenter! : Noop;
    this._groupResolver = TopLevel.Flipper!;
    this._featureResolver = TopLevel.Flipper!;
    this._instanceKey = null;
    const memoize = Object.hasOwn(options, "memoize") ? options.memoize : true;
    if (memoize) adapter = new Memoizable(adapter);
    this.adapter = adapter;
    this._memoizedFeatures = new Map();
  }

  /** @internal */
  claimInstanceOwner(configuration: InstanceOwner): this {
    if (this._instanceOwner === configuration) return this;

    if (this._instanceOwner) {
      throw new InvalidConfigurationValue(
        "A Flipper DSL cannot be shared by multiple Flipper instances",
      );
    }

    this._instanceOwner = configuration;
    if (configuration !== TopLevel.Flipper) {
      this._groupResolver = configuration;
      this._featureResolver = this;
      this._instanceKey = configuration.name;
      this._memoizedFeatures.clear();
    }
    return this;
  }

  async isEnabled(name: string, ...args: unknown[]): Promise<boolean> {
    return await this.feature(name).isEnabled(...args);
  }

  async enable(name: string, ...args: [thing?: unknown]): Promise<boolean> {
    return await this.feature(name).enable(...args);
  }

  async enableExpression(name: string, expression: unknown): Promise<boolean> {
    return await this.feature(name).enableExpression(expression);
  }

  async addExpression(name: string, expression: unknown): Promise<boolean> {
    return await this.feature(name).addExpression(expression);
  }

  async enableActor(name: string, actor: unknown): Promise<boolean> {
    return await this.feature(name).enableActor(actor);
  }

  async enableGroup(name: string, group: unknown): Promise<boolean> {
    return await this.feature(name).enableGroup(group);
  }

  async enablePercentageOfTime(name: string, percentage: unknown): Promise<boolean> {
    return await this.feature(name).enablePercentageOfTime(percentage);
  }

  async enablePercentageOfActors(name: string, percentage: unknown): Promise<boolean> {
    return await this.feature(name).enablePercentageOfActors(percentage);
  }

  async disable(name: string, ...args: [thing?: unknown]): Promise<boolean> {
    return await this.feature(name).disable(...args);
  }

  async disableExpression(name: string): Promise<boolean> {
    return await this.feature(name).disableExpression();
  }

  async removeExpression(name: string, expression: unknown): Promise<boolean | null> {
    return await this.feature(name).removeExpression(expression);
  }

  async disableActor(name: string, actor: unknown): Promise<boolean> {
    return await this.feature(name).disableActor(actor);
  }

  async disableGroup(name: string, group: unknown): Promise<boolean> {
    return await this.feature(name).disableGroup(group);
  }

  async disablePercentageOfTime(name: string): Promise<boolean> {
    return await this.feature(name).disablePercentageOfTime();
  }

  async disablePercentageOfActors(name: string): Promise<boolean> {
    return await this.feature(name).disablePercentageOfActors();
  }

  async add(name: string): Promise<boolean> {
    return await this.feature(name).add();
  }

  async isExist(name: string): Promise<boolean> {
    return await this.feature(name).isExist();
  }

  async remove(name: string): Promise<boolean> {
    return await this.feature(name).remove();
  }

  feature(name: string): Feature {
    if (typeof name !== "string") {
      throw new ArgumentError(`${rbObjAsString(name)} must be a String or Symbol`);
    }

    return this._memoizedFeatures.computeIfAbsent(
      name,
      () =>
        new Feature(name, this.adapter, {
          instrumenter: this.instrumenter,
          groupResolver: this._groupResolver,
          featureResolver: this._featureResolver,
          instanceKey: this._instanceKey,
        }),
    );
  }

  async preload(names: readonly string[]): Promise<Feature[]> {
    const features = names.map((name) => this.feature(name));
    await this.adapter.getMulti(features);
    return features;
  }

  async preloadAll(): Promise<Feature[]> {
    const featureKeys = keys(await this.adapter.getAll());
    return featureKeys.map((key) => this.feature(key));
  }

  isPreload(): boolean {
    return true;
  }

  /** @noRailsEquivalent PERMANENT */
  declare get: DSL["feature"];

  group(name: string): Group {
    return this._groupResolver.group(name);
  }

  register(...args: Parameters<Extended<typeof Groups>["register"]>): Group {
    return this._groupResolver.register(...args);
  }

  groups(): Set<Group> {
    return this._groupResolver.groups();
  }

  groupNames(): Set<string> {
    return this._groupResolver.groupNames();
  }

  isGroupExists(name: string): boolean {
    return this._groupResolver.isGroupExists(name);
  }

  unregisterGroups(): Record<string, Group> {
    return this._groupResolver.unregisterGroups();
  }

  async expression(name: string): Promise<Expression | Constant | null> {
    return await this.feature(name).expression();
  }

  /** @missingRailsCall to_set — PERMANENT */
  async features(): Promise<Set<Feature>> {
    return new Set([...(await this.adapter.features())].map((name) => this.feature(name)));
  }

  isReadOnly(): boolean {
    return this.adapter.isReadOnly();
  }

  async sync(): Promise<null> {
    return null;
  }

  get syncSecret(): string | false | null {
    return null;
  }
}

DSL.prototype.get = DSL.prototype.feature;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => DSL, null, "Flipper::DSL"]]);
