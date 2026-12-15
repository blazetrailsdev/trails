import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { CurrentAttributes } from "../current-attributes.js";

/** @internal */
function beforeSetup(this: object): unknown {
  CurrentAttributes.clearAll();
  return rbCallSuper(this, beforeSetup);
}

/** @internal */
async function afterTeardown(this: object): Promise<void> {
  await rbCallSuper(this, afterTeardown);
  CurrentAttributes.clearAll();
}

export const TestHelper = { beforeSetup, afterTeardown };

CurrentAttributes.TestHelper = TestHelper;
