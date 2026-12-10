import type { MultiConnection as MultiConnectionClass } from "./pipeline.js";

/** @noRailsEquivalent PERMANENT */
export let MultiConnection: typeof MultiConnectionClass;

/** @noRailsEquivalent PERMANENT */
export function _setMultiConnection(klass: typeof MultiConnectionClass): void {
  MultiConnection = klass;
}
