import type { AASMRecord } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface AllowEventOptions {
  with?: readonly unknown[];
  on?: string;
}

/** @noRailsEquivalent PERMANENT */
export async function toAllowEvent(
  obj: Pick<AASMRecord, "aasm">,
  event: string,
  options: AllowEventOptions = {},
): Promise<{ pass: boolean; message: () => string }> {
  const { with: args = [], on: stateMachineName = "default" } = options;
  const pass = await obj.aasm(stateMachineName).mayFireEvent(event, ...args);
  return {
    pass,
    message: () =>
      `expected that the event :${event} would ${pass ? "not " : ""}be allowed (on :${stateMachineName})`,
  };
}
