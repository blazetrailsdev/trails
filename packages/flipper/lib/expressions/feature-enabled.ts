import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "@blazetrails/ruby-compat/async-context-adapter";
import { rbObjAsString, rtest, TopLevel } from "@blazetrails/ruby-compat/object";
import { Set } from "@blazetrails/ruby-compat/set";
import { checkArity } from "@blazetrails/ruby-compat/string/support";

type Evaluating = Record<string, Set<unknown>>;

let _adapter: AsyncContextAdapter | null = null;
let _current: AsyncContext<Evaluating> | null = null;

/** @noRailsEquivalent PERMANENT */
function _context(): AsyncContext<Evaluating> {
  const adapter = getAsyncContext();
  if (!_current || _adapter !== adapter) {
    _adapter = adapter;
    _current = adapter.create<Evaluating>();
  }
  return _current;
}

interface FeatureResolver {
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

  static async call(
    featureName: unknown,
    options: { context: FeatureEnabledContext },
  ): Promise<boolean> {
    checkArity(arguments.length - 1, 1, 1);
    const { context } = options;
    const evaluating = new Set<unknown>(_context().getStore()?.[this.EVALUATING_KEY]);
    featureName = rbObjAsString(featureName);
    const currentFeature = rbObjAsString(context.featureName);
    const instanceKey = context.flipperInstanceKey;
    const featureIdentity = rtest(instanceKey) ? [instanceKey, featureName] : featureName;
    const currentIdentity = rtest(instanceKey) ? [instanceKey, currentFeature] : currentFeature;

    const addedCurrent = !evaluating.has(currentIdentity);
    evaluating.add(currentIdentity);

    try {
      if (evaluating.has(featureIdentity)) return false;

      evaluating.add(featureIdentity);
      const actor = context.actor;
      const featureResolver = Object.hasOwn(context, "featureResolver")
        ? context.featureResolver!
        : (TopLevel.Flipper as unknown as FeatureResolver);
      return await _context().run({ [this.EVALUATING_KEY]: evaluating }, () =>
        rtest(actor)
          ? featureResolver.isEnabled(featureName as string, actor)
          : featureResolver.isEnabled(featureName as string),
      );
    } finally {
      evaluating.delete(featureIdentity);
      if (addedCurrent) evaluating.delete(currentIdentity);
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => FeatureEnabled, null, "Flipper::Expressions::FeatureEnabled"]]);
