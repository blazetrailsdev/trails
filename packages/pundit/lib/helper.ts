import type { PunditModel, ResolvedScope } from "./context.js";

interface HelperHost {
  punditPolicyScope(scope: unknown): unknown;
}

export const Helper = {
  policyScope<const T>(scope: T): ResolvedScope<PunditModel<T>> {
    return (this as unknown as HelperHost).punditPolicyScope(scope) as ResolvedScope<
      PunditModel<T>
    >;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Helper, null, "Pundit::Helper"]]);
