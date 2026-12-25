import { NotImplementedError } from "./not-implemented-error.js";
import { getProcessAdapter } from "./process-adapter.js";

/** @noRailsEquivalent PERMANENT — Ruby core `GC` (`vendor/ruby/v3.3.11/gc.rb:15`). */
export const GC = {
  /**
   * `GC.start` (`vendor/ruby/v3.3.11/gc.rb:38`): a full collection that has finished when it
   * returns. A host whose process adapter has no `gc` raises, as Ruby does for a
   * method its platform lacks.
   *
   * @noRailsEquivalent PERMANENT
   */
  start(): null {
    const adapter = getProcessAdapter();
    if (adapter.gc === undefined) {
      throw new NotImplementedError("start() function is unimplemented on this machine");
    }
    adapter.gc();
    return null;
  },
};
