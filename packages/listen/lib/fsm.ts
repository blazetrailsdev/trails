import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { extend, included } from "@blazetrails/ruby-compat/include";
import { ConditionVariable, Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbInspect, rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { isSymbol, stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";

/** @noRailsEquivalent PERMANENT */
export type StateBlock = (this: never) => unknown;

/** @noRailsEquivalent PERMANENT */
export interface FSMClass {
  /** @internal */
  _startState?: string;
  /** @internal */
  _states?: Record<string, State>;
  startState(newStartState?: string | null): string;
  states(): Record<string, State>;
}

/** @noRailsEquivalent PERMANENT */
export interface FSMHost {
  constructor: FSMClass;
  /** @internal */
  _fsmInitialized?: boolean;
  /** @internal */
  _state: string;
  /** @internal */
  _mutex: Mutex;
  /** @internal */
  _stateChanged: ConditionVariable;
  /** @internal */
  _transitionBang(newStateName: string, block?: (() => unknown) | null): Promise<void>;
  /** @internal */
  _validateAndSanitizeNewState(newStateName: string): State | null;
  /** @internal */
  _transitionWithCallbacksBang(newState: State): Promise<void>;
  /** @internal */
  _currentState(): State | undefined;
}

export class State {
  readonly name: string;
  readonly transitions: string[] | null;
  private _block: StateBlock | null;

  constructor(
    name: string,
    transitions: string | string[] | null,
    block: StateBlock | null = null,
  ) {
    this.name = name;
    this._block = block;
    this.transitions =
      transitions != null
        ? (Array.isArray(transitions) ? transitions : [transitions]).map(stringToSym)
        : null;
  }

  async call(obj: object): Promise<unknown> {
    return this._block != null ? await (this._block as (this: object) => unknown).call(obj) : null;
  }

  isValidTransition(newState: string): boolean {
    return this.transitions == null || this.transitions.includes(stringToSym(newState));
  }
}

export const ClassMethods = {
  startState(this: FSMClass, newStartState: string | null = null): string {
    if (newStartState != null) {
      if (!isSymbol(newStartState)) {
        throw new ArgumentError(`state name must be a Symbol (got ${rbInspect(newStartState)})`);
      }
      return (this._startState = newStartState);
    } else {
      if (!Object.hasOwn(this, "_startState")) {
        throw new ArgumentError("`start_state :<state>` must be declared before `new`");
      }
      return this._startState!;
    }
  },

  states(this: FSMClass): Record<string, State> {
    return Object.hasOwn(this, "_states") ? this._states! : (this._states = {});
  },

  state(
    this: FSMClass,
    stateName: string,
    { to = null }: { to?: string | string[] | null } = {},
    block: StateBlock | null = null,
  ): State {
    if (!isSymbol(stateName)) {
      throw new ArgumentError(`state name must be a Symbol (got ${rbInspect(stateName)})`);
    }
    return (this.states()[stateName] = new State(stateName, to, block));
  },
};

export const FSM = {
  ClassMethods,
  State,

  [included](klass: object): void {
    extend(klass, ClassMethods);
  },

  initializeFsm(this: FSMHost): void {
    this._fsmInitialized = true;
    this._state = this.constructor.startState();
    this._mutex = new Mutex();
    this._stateChanged = new ConditionVariable();
  },

  get state(): string {
    return (this as unknown as FSMHost)._state;
  },

  async waitForState(
    this: FSMHost,
    ...args: [...waitForStates: string[], options: { timeout?: number | null }] | string[]
  ): Promise<boolean> {
    const last = args.at(-1);
    const { timeout = null } =
      last != null && typeof last === "object" ? (args.pop() as { timeout?: number | null }) : {};
    const waitForStates = args as string[];
    for (const state of waitForStates) {
      if (!isSymbol(state)) {
        throw new ArgumentError(`states must be symbols (got ${rbInspect(state)})`);
      }
    }
    return this._mutex.synchronize(async () => {
      if (!waitForStates.includes(this._state)) {
        await this._stateChanged.wait(this._mutex, timeout);
      }
      return waitForStates.includes(this._state);
    });
  },

  /** @internal */
  async _transition(this: FSMHost, newStateName: string): Promise<void> {
    if (!isSymbol(newStateName)) {
      throw new ArgumentError(`state name must be a Symbol (got ${rbInspect(newStateName)})`);
    }
    const newState = this._validateAndSanitizeNewState(newStateName);
    if (newState != null) {
      await this._transitionWithCallbacksBang(newState);
    }
  },

  /** @internal */
  async _transitionBang(
    this: FSMHost,
    newStateName: string,
    block: (() => unknown) | null = null,
  ): Promise<void> {
    if (!isSymbol(newStateName)) {
      throw new ArgumentError(`state name must be a Symbol (got ${rbInspect(newStateName)})`);
    }
    if (this._fsmInitialized !== true) {
      throw new ArgumentError("FSM not initialized. You must call initialize_fsm from initialize!");
    }
    await this._mutex.synchronize(async () => {
      if (block != null) await block();
      this._state = newStateName;
      this._stateChanged.broadcast();
    });
  },

  /** @internal */
  _validateAndSanitizeNewState(this: FSMHost, newStateName: string): State | null {
    if (this._state === newStateName) return null;

    const currentState = this._currentState();
    if (currentState != null && !currentState.isValidTransition(newStateName)) {
      const valid = currentState.transitions!.map(symbolToS).join(", ");
      const msg = `${rbModName(rbObjClass(this))} can't change state from '${symbolToS(this._state)}' to '${symbolToS(newStateName)}', only to: ${valid}`;
      throw new ArgumentError(msg);
    }

    const newState = this.constructor.states()[newStateName];
    if (newState == null) {
      if (newStateName !== this.constructor.startState()) {
        throw new ArgumentError(
          `invalid state for ${rbModName(rbObjClass(this))}: ${symbolToS(newStateName)}`,
        );
      }
    }

    return newState ?? null;
  },

  /** @internal */
  async _transitionWithCallbacksBang(this: FSMHost, newState: State): Promise<void> {
    await this._transitionBang(newState.name);
    await newState.call(this);
  },

  /** @internal */
  _currentState(this: FSMHost): State | undefined {
    return this.constructor.states()[this._state];
  },
};
