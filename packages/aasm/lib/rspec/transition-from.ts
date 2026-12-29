import { camelized, rbFSend, rtest } from "@blazetrails/ruby-compat/object";
import { InvalidTransition } from "../errors.js";
import type { AASMRecord } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface TransitionFromOptions {
  to: string;
  onEvent: string | readonly [event: string, ...args: unknown[]];
  on?: string;
}

/** @noRailsEquivalent PERMANENT */
export function eventMethod(event: string): string {
  return event.endsWith("!") ? `${camelized(event.slice(0, -1))}Bang` : camelized(event);
}

/** @noRailsEquivalent PERMANENT */
export async function toTransitionFrom(
  obj: Pick<AASMRecord, "aasm">,
  fromState: string,
  options: TransitionFromOptions,
): Promise<{ pass: boolean; message: () => string }> {
  const { to: toState, on: stateMachineName = "default" } = options;
  const [event, ...args] =
    typeof options.onEvent === "string" ? [options.onEvent] : options.onEvent;
  obj.aasm(stateMachineName).currentState = fromState;
  let pass: boolean;
  try {
    pass =
      rtest(await rbFSend(obj, eventMethod(event), ...args)) &&
      obj.aasm(stateMachineName).currentState === toState;
  } catch (e) {
    if (!(e instanceof InvalidTransition)) throw e;
    pass = false;
  }
  const { currentState } = obj.aasm(stateMachineName);
  return {
    pass,
    message: () =>
      `expected that :${currentState} would ${pass ? "not " : ""}be :${toState} (on :${stateMachineName})`,
  };
}
