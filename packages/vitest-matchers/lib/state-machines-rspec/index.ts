import { expect } from "vitest";
import { matchers } from "./matchers.js";

export { matchers, type StateMachineMatchers } from "./matchers.js";
export { HandleEventMatcher } from "./matchers/events/handle-event.js";
export { RejectEventMatcher } from "./matchers/events/reject-event.js";
export { HaveStateMatcher } from "./matchers/states/have-state.js";
export { RejectStateMatcher } from "./matchers/states/reject-state.js";
export { HandleTransitionFromMatcher } from "./matchers/transitions/transition-from.js";
export {
  StateMachinesIntrospector,
  StateMachinesIntrospectorError,
} from "./state-machines-introspector.js";

expect.extend(matchers);
