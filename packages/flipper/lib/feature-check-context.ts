import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { FeatureResolver } from "./expressions/feature-enabled.js";
import type { GateValues } from "./gate-values.js";
import type { Actor } from "./types/actor.js";
import type { GroupResolver } from "./types/group.js";

interface CheckedFeature {
  readonly groupResolver: GroupResolver;
  readonly featureResolver: FeatureResolver;
  readonly instanceKey: unknown;
}

interface FeatureCheckContextOptions {
  featureName: string;
  values: GateValues;
  actors: readonly Actor[] | null;
  feature?: CheckedFeature | null;
}

export class FeatureCheckContext {
  readonly featureName: string;
  readonly values: GateValues;
  readonly actors: readonly Actor[] | null;
  /** @internal */
  private _feature: CheckedFeature | null;

  /** @inventedArm rbGetKwargs — PERMANENT */
  constructor(options: FeatureCheckContextOptions) {
    rbGetKwargs(options, ["featureName", "values", "actors", "feature"], 3);
    const { featureName, values, actors, feature = null } = options;
    this.featureName = featureName;
    this.values = values;
    this.actors = actors;
    this._feature = feature;
  }

  get groupResolver(): GroupResolver {
    return this._feature
      ? this._feature.groupResolver
      : (TopLevel.Flipper as unknown as GroupResolver);
  }

  get featureResolver(): FeatureResolver {
    return this._feature
      ? this._feature.featureResolver
      : (TopLevel.Flipper as unknown as FeatureResolver);
  }

  get instanceKey(): unknown {
    return this._feature ? this._feature.instanceKey : null;
  }

  isActors(): this is this & { readonly actors: readonly Actor[] } {
    return this.actors != null && this.actors.length !== 0;
  }

  get groupsValue(): Set<string> {
    return this.values.groups;
  }

  get actorsValue(): Set<string> {
    return this.values.actors;
  }

  get booleanValue(): boolean {
    return this.values.boolean;
  }

  get percentageOfActorsValue(): number | bigint {
    return this.values.percentageOfActors;
  }

  get percentageOfTimeValue(): number | bigint {
    return this.values.percentageOfTime;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => FeatureCheckContext, null, "Flipper::FeatureCheckContext"]]);
