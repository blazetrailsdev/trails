import { expect } from "vitest";
import type { AASMRecord } from "../namespaces.js";

export async function assertTransitionToAllowed(
  object: Pick<AASMRecord, "aasm">,
  toState: string,
  options: { on?: string } = {},
): Promise<void> {
  const stateMachineName = Object.hasOwn(options, "on") ? options.on : "default";
  const states = (await object.aasm(stateMachineName).states({ permitted: true })) ?? [];
  expect(
    states.some((state) => state.equals(toState)),
    `Expected that the state :${toState} would be reachable (on :${stateMachineName})`,
  ).toBe(true);
}

export async function refuteTransitionToAllowed(
  object: Pick<AASMRecord, "aasm">,
  toState: string,
  options: { on?: string } = {},
): Promise<void> {
  const stateMachineName = Object.hasOwn(options, "on") ? options.on : "default";
  const states = (await object.aasm(stateMachineName).states({ permitted: true })) ?? [];
  expect(
    states.some((state) => state.equals(toState)),
    `Expected that the state :${toState} would be reachable (on :${stateMachineName})`,
  ).toBe(false);
}
