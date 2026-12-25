import { AllMatcher, LoopbackMatcher } from "./matcher.js";

export const MatcherHelpers = {
  get all(): AllMatcher {
    return AllMatcher.instance();
  },

  get any(): AllMatcher {
    return AllMatcher.instance();
  },

  get same(): LoopbackMatcher {
    return LoopbackMatcher.instance();
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => MatcherHelpers, null, "StateMachines::MatcherHelpers"]]);
