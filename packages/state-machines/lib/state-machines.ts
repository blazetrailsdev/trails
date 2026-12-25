import { VERSION } from "./version.js";
import "./core.js";
import "./core-ext.js";
import "./stdio-renderer.js";
import { StateMachines } from "./namespaces.js";

StateMachines.VERSION = VERSION;

export { StateMachines };
export {
  Error,
  IntegrationError,
  IntegrationNotFound,
  InvalidContext,
  InvalidEvent,
  InvalidParallelTransition,
  InvalidTransition,
} from "./error.js";
export { Integrations } from "./integrations.js";
export { Machine } from "./machine.js";
export { MacroMethods } from "./macro-methods.js";
export type { Transition } from "./transition.js";
export type { RefusalReason, StateName } from "./namespaces.js";
export type {
  StateMachineClassMethods,
  StateMachineMethods,
  StateMachineShape,
} from "./state-machine-methods.js";
