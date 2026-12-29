import { rbFSend, rtest } from "@blazetrails/ruby-compat/object";
import { expect } from "vitest";
import type { AASMRecord } from "../namespaces.js";
import { eventMethod } from "../rspec/transition-from.js";

/** @noRailsEquivalent PERMANENT */
export interface TransitionsFromOptions {
  to: string;
  onEvent: string;
  on?: string;
}

export async function assertTransitionsFrom(
  object: Pick<AASMRecord, "aasm">,
  fromState: string,
  ...args: [options: TransitionsFromOptions, ...args: unknown[]]
): Promise<void> {
  const options = args[0];
  options.on ??= "default";
  expect(
    await _isTransitionsFrom(object, fromState, args, options),
    `Expected transition state to :${options.to} from :${fromState} on event :${options.onEvent}, (on :${options.on})`,
  ).toBe(true);
}

export async function refuteTransitionsFrom(
  object: Pick<AASMRecord, "aasm">,
  fromState: string,
  ...args: [options: TransitionsFromOptions, ...args: unknown[]]
): Promise<void> {
  const options = args[0];
  options.on ??= "default";
  expect(
    await _isTransitionsFrom(object, fromState, args, options),
    `Expected transition state to :${options.to} from :${fromState} on event :${options.onEvent}, (on :${options.on})`,
  ).toBe(false);
}

/** @internal */
export async function _isTransitionsFrom(
  object: Pick<AASMRecord, "aasm">,
  fromState: string,
  args: readonly unknown[],
  options: TransitionsFromOptions,
): Promise<boolean> {
  const stateMachineName = options.on;
  object.aasm(stateMachineName).currentState = fromState;
  return (
    rtest(await rbFSend(object, eventMethod(options.onEvent), ...args)) &&
    options.to === object.aasm(stateMachineName).currentState
  );
}
