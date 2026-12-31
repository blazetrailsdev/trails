import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rtest, TopLevel } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { Thread } from "@blazetrails/ruby-compat/thread";

export interface FeatureResolver {
  isEnabled(featureName: string, ...actors: unknown[]): Promise<boolean>;
}

interface FeatureEnabledContext {
  featureName?: unknown;
  flipperInstanceKey?: unknown;
  actor?: unknown;
  featureResolver?: FeatureResolver;
}

export class FeatureEnabled {
  static readonly EVALUATING_KEY = "flipper_evaluating_features";

  static call(featureName: unknown, kwargs: { context: FeatureEnabledContext }): Promise<boolean>;
  /** @inventedArm forkLocal — PERMANENT */
  static async call(
    featureName: unknown,
    { context }: { context?: FeatureEnabledContext } = {},
  ): Promise<boolean> {
    checkArity(arguments.length - 1, 1, 1);
    return await Thread.forkLocal(this.EVALUATING_KEY, async () => {
      const evaluating = rbObjDup(
        (Thread.current().get(this.EVALUATING_KEY) as Set<unknown> | null) ?? new Set<unknown>(),
      );
      Thread.current().set(this.EVALUATING_KEY, evaluating);
      featureName = rbObjAsString(featureName);
      const currentFeature = rbObjAsString(context!.featureName);
      const instanceKey = context!.flipperInstanceKey;
      const featureIdentity = rtest(instanceKey) ? [instanceKey, featureName] : featureName;
      const currentIdentity = rtest(instanceKey) ? [instanceKey, currentFeature] : currentFeature;

      const addedCurrent = !evaluating.has(currentIdentity);
      evaluating.add(currentIdentity);

      try {
        if (evaluating.has(featureIdentity)) return false;

        evaluating.add(featureIdentity);
        const actor = context!.actor;
        const featureResolver = Object.hasOwn(context!, "featureResolver")
          ? context!.featureResolver!
          : TopLevel.Flipper!;
        if (rtest(actor)) {
          return await featureResolver.isEnabled(featureName as string, actor);
        } else {
          return await featureResolver.isEnabled(featureName as string);
        }
      } finally {
        evaluating.delete(featureIdentity);
        if (addedCurrent) evaluating.delete(currentIdentity);
      }
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => FeatureEnabled, null, "Flipper::Expressions::FeatureEnabled"]]);
