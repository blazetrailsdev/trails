import "../constants.job-runtime.generated.js";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import * as RuntimeRegistry from "../runtime-registry.js";

/** @internal */
function instrument(
  this: object,
  operation: string,
  payload: Record<string, unknown> = {},
  block?: () => unknown,
): unknown {
  if (operation === "perform" && block) {
    return rbCallSuper(this, instrument, operation, payload, async () => {
      const dbRuntimeBeforePerform = RuntimeRegistry.stats().sqlRuntime;
      const result = await block();
      payload["dbRuntime"] = RuntimeRegistry.stats().sqlRuntime - dbRuntimeBeforePerform;
      return result;
    });
  } else {
    return rbCallSuper(this, instrument, operation, payload, block);
  }
}

export const JobRuntime = { instrument };
