import type { EngineErrors } from "../database.js";

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function changeCounter(errors: EngineErrors, prepare: () => () => number): () => number {
  let read: (() => number) | null = null;
  return () => {
    try {
      read ??= prepare();
    } catch (e) {
      if (errors.errcode(e) === null) throw e;
      return 0;
    }
    return read();
  };
}
