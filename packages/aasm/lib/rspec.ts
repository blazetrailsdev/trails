import { expect } from "vitest";
import { toAllowEvent, type AllowEventOptions } from "./rspec/allow-event.js";
import { toAllowTransitionTo, type AllowTransitionToOptions } from "./rspec/allow-transition-to.js";
import { toHaveState, type HaveStateOptions } from "./rspec/have-state.js";
import { toTransitionFrom, type TransitionFromOptions } from "./rspec/transition-from.js";

declare module "vitest" {
  // eslint-disable-next-line unused-imports/no-unused-vars
  interface Matchers<R, T> {
    toAllowEvent(event: string, options?: AllowEventOptions): Promise<R>;
    toAllowTransitionTo(state: string, options?: AllowTransitionToOptions): Promise<R>;
    toHaveState(state: string, options?: HaveStateOptions): R;
    toTransitionFrom(fromState: string, options: TransitionFromOptions): Promise<R>;
  }
}

expect.extend({ toAllowEvent, toAllowTransitionTo, toHaveState, toTransitionFrom });
