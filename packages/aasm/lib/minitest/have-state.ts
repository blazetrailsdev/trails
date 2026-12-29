import { expect } from "vitest";
import type { AASMRecord } from "../namespaces.js";

export function assertHaveState(
  object: Pick<AASMRecord, "aasm">,
  state: string,
  options: { on?: string } = {},
): void {
  const stateMachineName = Object.hasOwn(options, "on") ? options.on : "default";
  const { currentState } = object.aasm(stateMachineName);
  expect(
    currentState === state,
    `Expected that :${currentState} would be :${state} (on :${stateMachineName})`,
  ).toBe(true);
}

export function refuteHaveState(
  object: Pick<AASMRecord, "aasm">,
  state: string,
  options: { on?: string } = {},
): void {
  const stateMachineName = Object.hasOwn(options, "on") ? options.on : "default";
  const { currentState } = object.aasm(stateMachineName);
  expect(
    currentState === state,
    `Expected that :${currentState} would be :${state} (on :${stateMachineName})`,
  ).toBe(false);
}
