import type { ResolvedScope } from "./context.js";

interface HelperHost {
  punditPolicyScope(scope: unknown): unknown;
}

export const Helper = {
  policyScope<T>(scope: T): ResolvedScope<T> {
    return (this as unknown as HelperHost).punditPolicyScope(scope) as never;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Helper, null, "Pundit::Helper"]]);
