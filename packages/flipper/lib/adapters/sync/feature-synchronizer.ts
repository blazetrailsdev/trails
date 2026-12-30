import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Actor } from "../../actor.js";
import type { GatesHash } from "../../adapter.js";
import type { Feature } from "../../feature.js";
import { GateValues } from "../../gate-values.js";

export class FeatureSynchronizer {
  /** @internal */
  private readonly _feature: Feature;
  /** @internal */
  private readonly _localGateValues: GateValues;
  /** @internal */
  private readonly _remoteGateValues: GateValues;
  /** @internal */
  private _defaultConfig?: GatesHash;
  /** @internal */
  private _defaultGateValues?: GateValues;

  get localExpression(): GateValues["expression"] {
    return this._localGateValues.expression;
  }

  get localBoolean(): GateValues["boolean"] {
    return this._localGateValues.boolean;
  }

  get localActors(): GateValues["actors"] {
    return this._localGateValues.actors;
  }

  get localGroups(): GateValues["groups"] {
    return this._localGateValues.groups;
  }

  get localPercentageOfActors(): GateValues["percentageOfActors"] {
    return this._localGateValues.percentageOfActors;
  }

  get localPercentageOfTime(): GateValues["percentageOfTime"] {
    return this._localGateValues.percentageOfTime;
  }

  get remoteExpression(): GateValues["expression"] {
    return this._remoteGateValues.expression;
  }

  get remoteBoolean(): GateValues["boolean"] {
    return this._remoteGateValues.boolean;
  }

  get remoteActors(): GateValues["actors"] {
    return this._remoteGateValues.actors;
  }

  get remoteGroups(): GateValues["groups"] {
    return this._remoteGateValues.groups;
  }

  get remotePercentageOfActors(): GateValues["percentageOfActors"] {
    return this._remoteGateValues.percentageOfActors;
  }

  get remotePercentageOfTime(): GateValues["percentageOfTime"] {
    return this._remoteGateValues.percentageOfTime;
  }

  constructor(feature: Feature, localGateValues: GateValues, remoteGateValues: GateValues) {
    this._feature = feature;
    this._localGateValues = localGateValues;
    this._remoteGateValues = remoteGateValues;
  }

  async call(): Promise<void> {
    if (this.isRemoteDisabled()) {
      if (this.isLocalDisabled()) return;
      await this._feature.disable();
    } else if (this.isRemoteBooleanEnabled()) {
      if (this.isLocalBooleanEnabled()) return;
      await this._feature.enable();
    } else {
      if (this.isLocalBooleanEnabled()) await this._feature.disable();
      await this.syncGroups();
      await this.syncActors();
      await this.syncExpression();
      await this.syncPercentageOfActors();
      await this.syncPercentageOfTime();
    }
  }

  /** @internal */
  private async syncExpression(): Promise<void> {
    if (rbEqual(this.localExpression, this.remoteExpression)) return;

    if (this.remoteExpression == null) {
      await this._feature.disableExpression();
    } else {
      await this._feature["enableExpressionFromSync"](this.remoteExpression);
    }
  }

  /** @internal */
  private async syncActors(): Promise<void> {
    const remoteActorsAdded = [...this.remoteActors].filter((x) => !this.localActors.has(x));
    for (const flipperId of remoteActorsAdded) {
      await this._feature.enableActor(new Actor(flipperId));
    }

    const remoteActorsRemoved = [...this.localActors].filter((x) => !this.remoteActors.has(x));
    for (const flipperId of remoteActorsRemoved) {
      await this._feature.disableActor(new Actor(flipperId));
    }
  }

  /** @internal */
  private async syncGroups(): Promise<void> {
    const remoteGroupsAdded = [...this.remoteGroups].filter((x) => !this.localGroups.has(x));
    for (const groupName of remoteGroupsAdded) {
      await this._feature.enableGroup(groupName);
    }

    const remoteGroupsRemoved = [...this.localGroups].filter((x) => !this.remoteGroups.has(x));
    for (const groupName of remoteGroupsRemoved) {
      await this._feature.disableGroup(groupName);
    }
  }

  /** @internal */
  private async syncPercentageOfActors(): Promise<void> {
    if (rbEqual(this.localPercentageOfActors, this.remotePercentageOfActors)) return;

    await this._feature.enablePercentageOfActors(this.remotePercentageOfActors);
  }

  /** @internal */
  private async syncPercentageOfTime(): Promise<void> {
    if (rbEqual(this.localPercentageOfTime, this.remotePercentageOfTime)) return;

    await this._feature.enablePercentageOfTime(this.remotePercentageOfTime);
  }

  /** @internal */
  private defaultConfig(): GatesHash {
    return (this._defaultConfig ??= this._feature.adapter.defaultConfig());
  }

  /** @internal */
  private defaultGateValues(): GateValues {
    return (this._defaultGateValues ??= new GateValues(this.defaultConfig()));
  }

  /** @internal */
  private isDefaultGateValues(gateValues: GateValues): boolean {
    return rbEqual(gateValues, this.defaultGateValues());
  }

  /** @internal */
  private isLocalDisabled(): boolean {
    return this.isDefaultGateValues(this._localGateValues);
  }

  /** @internal */
  private isRemoteDisabled(): boolean {
    return this.isDefaultGateValues(this._remoteGateValues);
  }

  /** @internal */
  private isLocalBooleanEnabled(): boolean {
    return this.localBoolean;
  }

  /** @internal */
  private isRemoteBooleanEnabled(): boolean {
    return this.remoteBoolean;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => FeatureSynchronizer, null, "Flipper::Adapters::Sync::FeatureSynchronizer"],
]);
