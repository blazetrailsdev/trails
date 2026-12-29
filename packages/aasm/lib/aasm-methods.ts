import type { AASMClass, AASMRecord } from "./namespaces.js";

type Camelized<S extends string> = S extends `${infer Head}_${infer Next}${infer Rest}`
  ? Next extends "_"
    ? `${Head}_${Camelized<`_${Rest}`>}`
    : `${Head}${Uppercase<Next>}${Camelized<Rest>}`
  : S;

/** @noRailsEquivalent PERMANENT */
export interface AASMShape {
  namespace?: string;
  state: string;
  event: string;
}

type StateName<M extends AASMShape, S extends string> = M["namespace"] extends string
  ? `${M["namespace"]}_${S}`
  : S;

type EventName<M extends AASMShape, E extends string> = M["namespace"] extends string
  ? `${E}_${M["namespace"]}`
  : E;

type StateMethods<M extends AASMShape> = {
  [S in M["state"] as `is${Capitalize<Camelized<StateName<M, S>>>}`]: () => boolean;
};

type EventMethods<M extends AASMShape> = {
  [
    E in M["event"] as
      | Camelized<EventName<M, E>>
      | `${Camelized<EventName<M, E>>}Bang`
      | `${Camelized<EventName<M, E>>}WithoutValidationBang`
      | `may${Capitalize<Camelized<EventName<M, E>>>}`
  ]: (...args: unknown[]) => Promise<boolean>;
};

/** @noRailsEquivalent PERMANENT */
export type AASMMethods<M extends AASMShape> = Omit<AASMRecord, "constructor"> &
  StateMethods<M> &
  EventMethods<M>;

/** @noRailsEquivalent PERMANENT */
export type AASMClassMethods<M extends Omit<AASMShape, "event">, Scope = unknown> = Pick<
  AASMClass,
  "aasm"
> & {
  readonly [S in M["state"] as `STATE_${Uppercase<StateName<M & AASMShape, S>>}`]: S;
} & {
  [S in M["state"] as Camelized<S> | Camelized<StateName<M & AASMShape, S>>]: () => Scope;
};
