import { rbInspect } from "@blazetrails/ruby-compat/object";
import { HandleEventMatcher } from "./matchers/events/handle-event.js";
import type { EventMatcherOptions } from "./matchers/events/matcher.js";
import { RejectEventMatcher } from "./matchers/events/reject-event.js";
import { HaveStateMatcher } from "./matchers/states/have-state.js";
import type { StateMatcherOptions } from "./matchers/states/matcher.js";
import { RejectStateMatcher } from "./matchers/states/reject-state.js";
import {
  HandleTransitionFromMatcher,
  type TransitionFromOptions,
} from "./matchers/transitions/transition-from.js";

type EventArgs = [event: string, ...events: (string | EventMatcherOptions)[]];
type StateArgs = [state: string, ...states: (string | StateMatcherOptions)[]];
type TransitionArgs = (string | TransitionFromOptions)[];

export interface StateMachineMatchers<R = unknown> {
  toHandleEvents(...events: EventArgs): Promise<R>;
  toHandleEvent(...events: EventArgs): Promise<R>;
  toRejectEvents(...events: EventArgs): Promise<R>;
  toRejectEvent(...events: EventArgs): Promise<R>;
  toHaveStates(...states: StateArgs): R;
  toHaveState(...states: StateArgs): R;
  toRejectStates(...states: StateArgs): R;
  toRejectState(...states: StateArgs): R;
  toTransitionFrom(...values: TransitionArgs): Promise<R>;
  toTransitionsFrom(...values: TransitionArgs): Promise<R>;
}

declare module "vitest" {
  // eslint-disable-next-line unused-imports/no-unused-vars
  interface Matchers<R, T> extends Omit<
    StateMachineMatchers<R>,
    "toHaveState" | "toTransitionFrom"
  > {
    toHaveState(...states: StateArgs): R;
    toTransitionFrom(...values: TransitionArgs): Promise<R>;
  }
}

interface MatcherResult {
  pass: boolean;
  message: () => string;
}

interface Matcher {
  readonly failureMessage: string | null;
  description(): string;
}

function result(matcher: Matcher, pass: boolean, subject: object): MatcherResult {
  return {
    pass,
    message: () =>
      pass
        ? `expected ${rbInspect(subject)} not to ${matcher.description()}`
        : (matcher.failureMessage ?? ""),
  };
}

async function toHandleEvents(subject: object, ...events: EventArgs): Promise<MatcherResult> {
  const matcher = new HandleEventMatcher(events);
  return result(matcher, await matcher.matches(subject), subject);
}

async function toRejectEvents(subject: object, ...events: EventArgs): Promise<MatcherResult> {
  const matcher = new RejectEventMatcher(events);
  return result(matcher, await matcher.matches(subject), subject);
}

function toHaveStates(subject: object, ...states: StateArgs): MatcherResult {
  const matcher = new HaveStateMatcher(states);
  return result(matcher, matcher.matches(subject), subject);
}

function toRejectStates(subject: object, ...states: StateArgs): MatcherResult {
  const matcher = new RejectStateMatcher(states);
  return result(matcher, matcher.matches(subject), subject);
}

async function toTransitionFrom(
  subject: object,
  ...values: TransitionArgs
): Promise<MatcherResult> {
  const matcher = new HandleTransitionFromMatcher(...values);
  return result(matcher, await matcher.matches(subject), subject);
}

export const matchers = {
  toHandleEvents,
  toHandleEvent: toHandleEvents,
  toRejectEvents,
  toRejectEvent: toRejectEvents,
  toHaveStates,
  toHaveState: toHaveStates,
  toRejectStates,
  toRejectState: toRejectStates,
  toTransitionFrom,
  toTransitionsFrom: toTransitionFrom,
};
