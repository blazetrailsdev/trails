import { expect } from "vitest";
import type { AASMRecord } from "../namespaces.js";

export async function assertEventAllowed(
  object: Pick<AASMRecord, "aasm">,
  event: string,
  options: { on?: string } = {},
): Promise<void> {
  const stateMachineName = Object.hasOwn(options, "on") ? options.on : "default";
  expect(
    await object.aasm(stateMachineName).mayFireEvent(event),
    `Expected that the event :${event} would be allowed (on :${stateMachineName})`,
  ).toBe(true);
}

export async function refuteEventAllowed(
  object: Pick<AASMRecord, "aasm">,
  event: string,
  options: { on?: string } = {},
): Promise<void> {
  const stateMachineName = Object.hasOwn(options, "on") ? options.on : "default";
  expect(
    await object.aasm(stateMachineName).mayFireEvent(event),
    `Expected that the event :${event} would not be allowed (on :${stateMachineName})`,
  ).toBe(false);
}
