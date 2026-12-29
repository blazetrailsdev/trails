import type { AASMRecord } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface HaveStateOptions {
  on?: string;
}

/** @noRailsEquivalent PERMANENT */
export function toHaveState(
  obj: Pick<AASMRecord, "aasm">,
  state: string,
  options: HaveStateOptions = {},
): { pass: boolean; message: () => string } {
  const { on: stateMachineName = "default" } = options;
  const { currentState } = obj.aasm(stateMachineName);
  const pass = currentState === state;
  return {
    pass,
    message: () =>
      `expected that :${currentState} would ${pass ? "not " : ""}be :${state} (on :${stateMachineName})`,
  };
}
