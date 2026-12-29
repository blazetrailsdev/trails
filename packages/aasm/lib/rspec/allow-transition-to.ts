import type { AASMRecord } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface AllowTransitionToOptions {
  with?: readonly unknown[];
  on?: string;
}

/** @noRailsEquivalent PERMANENT */
export async function toAllowTransitionTo(
  obj: Pick<AASMRecord, "aasm">,
  state: string,
  options: AllowTransitionToOptions = {},
): Promise<{ pass: boolean; message: () => string }> {
  const { with: args = [], on: stateMachineName = "default" } = options;
  const states = await obj.aasm(stateMachineName).states({ permitted: true }, ...args);
  const pass = (states ?? []).some((s) => s.equals(state));
  return {
    pass,
    message: () =>
      `expected that the state :${state} would ${pass ? "not " : ""}be reachable (on :${stateMachineName})`,
  };
}
