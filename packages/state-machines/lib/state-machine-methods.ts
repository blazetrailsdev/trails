import type { EventRequirements } from "./event-collection.js";
import type { InitializeStatesOptions, MachineCollection } from "./machine-collection.js";
import type { MachineClass, RefusalReason } from "./namespaces.js";
import type { PathCollection, PathRequirements } from "./path-collection.js";
import type { Transition } from "./transition.js";

type Camelized<S extends string> = S extends `${infer Head}_${infer Next}${infer Rest}`
  ? Next extends "_"
    ? `${Head}_${Camelized<`_${Rest}`>}`
    : `${Head}${Uppercase<Next>}${Camelized<Rest>}`
  : S;

/** @noRailsEquivalent PERMANENT */
export interface StateMachineShape {
  name?: string;
  attribute?: string;
  namespace?: string;
  action?: string;
  state: string;
  event: string;
}

type NameOf<M extends StateMachineShape> = M["name"] extends string ? M["name"] : "state";

type AttributeOf<M extends StateMachineShape> = M["attribute"] extends string
  ? M["attribute"]
  : NameOf<M>;

type Attribute<
  M extends StateMachineShape,
  Suffix extends string,
> = Camelized<`${NameOf<M>}_${Suffix}`>;

type StateMethods<M extends StateMachineShape> = {
  [
    S in M["state"] as `is${Capitalize<Camelized<M["namespace"] extends string ? `${M["namespace"]}_${S}` : S>>}`
  ]: () => boolean;
};

type EventMethod<M extends StateMachineShape, E extends string> = Camelized<
  M["namespace"] extends string ? `${E}_${M["namespace"]}` : E
>;

type EventMethods<M extends StateMachineShape> = {
  [E in M["event"] as EventMethod<M, E>]: (...args: unknown[]) => Promise<Transition | false>;
} & {
  [E in M["event"] as `${EventMethod<M, E>}Bang`]: (...args: unknown[]) => Promise<Transition>;
} & {
  [E in M["event"] as `can${Capitalize<EventMethod<M, E>>}`]: (
    requirements?: EventRequirements,
  ) => Promise<boolean>;
} & {
  [E in M["event"] as `${EventMethod<M, E>}Transition`]: (
    requirements?: EventRequirements,
    ...args: unknown[]
  ) => Promise<Transition | null>;
} & {
  readonly [E in M["event"] as `${EventMethod<M, E>}Refusal`]: RefusalReason | null;
};

type MachineMethods<M extends StateMachineShape> = {
  [K in AttributeOf<M>]: string | null;
} & {
  [K in `is${Capitalize<Camelized<NameOf<M>>>}`]: (state: M["state"] | null) => boolean;
} & {
  [K in Attribute<M, "events">]: (requirements?: EventRequirements) => Promise<M["event"][]>;
} & {
  [K in Attribute<M, "transitions">]: (requirements?: EventRequirements) => Promise<Transition[]>;
} & {
  [K in Attribute<M, "paths">]: (requirements?: PathRequirements) => Promise<PathCollection>;
} & {
  [K in `fire${Capitalize<Attribute<M, "event">>}`]: (
    event: M["event"],
    ...args: unknown[]
  ) => Promise<Transition | false>;
} & {
  readonly [K in Attribute<M, "name">]: M["state"] | null;
} & {
  readonly [K in `human${Capitalize<Attribute<M, "name">>}`]: string;
};

type ActionMethods<M extends StateMachineShape> = M["action"] extends string
  ? { [K in Attribute<M, "event">]: string | null } & {
      [K in Attribute<M, "event_transition">]: Transition | null;
    }
  : unknown;

interface SharedMethods {
  fireEvents(...events: (string | boolean)[]): Promise<unknown>;
  fireEventsBang(...events: (string | boolean)[]): Promise<unknown>;
  initializeStateMachines(options?: InitializeStatesOptions): null;
  initializeStateMachines<T>(block: () => T): T;
  initializeStateMachines<T>(options: InitializeStatesOptions, block: () => T): T;
}

/** @noRailsEquivalent PERMANENT */
export type StateMachineMethods<M extends StateMachineShape> = SharedMethods &
  MachineMethods<M> &
  ActionMethods<M> &
  StateMethods<M> &
  EventMethods<M>;

interface SharedClassMethods {
  readonly stateMachines: MachineCollection;
  stateMachine: MachineClass["stateMachine"];
}

/** @noRailsEquivalent PERMANENT */
export type StateMachineClassMethods<M extends StateMachineShape> = SharedClassMethods & {
  [K in `human${Capitalize<Attribute<M, "name">>}`]: (state: M["state"] | null) => string;
} & {
  [K in `human${Capitalize<Attribute<M, "event_name">>}`]: (event: M["event"]) => string;
};
