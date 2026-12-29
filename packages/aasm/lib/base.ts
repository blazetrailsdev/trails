import { Time } from "@blazetrails/date";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { constDefined, constSet, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { STDERR } from "@blazetrails/ruby-compat/io";
import { Logger } from "@blazetrails/ruby-compat/logger";
import {
  camelized,
  isPlainHash,
  rbInspect,
  rbModDefineMethod,
  rbModMethodDefined,
  rbObjClass,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { blockArg } from "@blazetrails/ruby-compat/string/support";
import type { AASM } from "./aasm.js";
import { Configuration } from "./configuration.js";
import type { Event } from "./core/event.js";
import type { State } from "./core/state.js";
import { NoDirectAssignmentError } from "./errors.js";
import { Localizer } from "./localizer.js";
import type {
  AASMBlock,
  AASMClass,
  AASMOptions,
  AASMRecord,
  Callback,
  EventBlock,
  EventOptions,
  InitialState,
  StateOptions,
} from "./namespaces.js";
import type { StateMachine } from "./state-machine.js";
import { StateMachineStore } from "./state-machine-store.js";

type FiringRecord = AASMRecord & Pick<AASM, "aasmFireEvent">;

export class Base<Record_ extends object = object> {
  /** @noRailsEquivalent PERMANENT */
  static readonly SKIP_VALIDATION_KEY = "aasm_skip_validation_on_save";

  readonly klass: AASMClass;
  readonly stateMachine: StateMachine;
  private _name: string;
  private _options: AASMOptions;

  constructor(
    klass: AASMClass,
    name: string,
    stateMachine: StateMachine,
    options: AASMOptions = {},
    _block: AASMBlock | null = null,
  ) {
    this.klass = klass;
    this._name = name;
    this.stateMachine = stateMachine;
    this.stateMachine.config.column ??= options.column ?? this.defaultColumn();
    this._options = options;

    this.configure("whinyTransitions", true);

    this.configure("createScopes", true);

    this.configure("skipValidationOnSave", false);

    this.configure("whinyPersistence", true);

    this.configure("useTransactions", true);

    this.configure("requiresNewTransaction", true);

    this.configure("requiresLock", false);

    this.configure("timestamps", false);

    this.configure("noDirectAssignment", false);

    this.configure("withKlass", Base);

    this.configure("enum", null);

    this.configure("namespace", false);

    this.configure("logger", new Logger(STDERR));

    this.setupTimestamps(this._name);

    this.setupNoDirectAssignment(this._name);
  }

  attributeName(columnName: string | null = null): string {
    if (columnName !== null) {
      this.stateMachine.config.column = columnName;
    } else {
      this.stateMachine.config.column ??= "aasm_state";
    }
    return this.stateMachine.config.column;
  }

  initialState(newInitialState: InitialState<Record_> | null = null): InitialState | null {
    if (newInitialState !== null) {
      return (this.stateMachine.initialState = newInitialState);
    } else {
      return this.stateMachine.initialState;
    }
  }

  state(name: string, options?: StateOptions<Record_>): string[];
  state(...names: string[]): string[];
  state(...args: unknown[]): string[] {
    const [names, options] = this.interpretStateArgs(args);
    for (const name of names) {
      this.stateMachine.addState(name, this.klass, options);

      const aasmName = this._name;
      const state = name;

      const methodName = this.isNamespace() ? `${this.namespace()}_${name}` : name;
      this.safelyDefineMethod(
        this.klass,
        camelized(`is_${methodName}`),
        function (this: FiringRecord) {
          return this.aasm(aasmName).currentState === state;
        },
      );

      const constName = this.isNamespace()
        ? `STATE_${this.namespace().toUpperCase()}_${name.toUpperCase()}`
        : `STATE_${name.toUpperCase()}`;
      if (!constDefined(this.klass, constName)) {
        constSet(this.klass, constName, name);
      }
    }
    return names;
  }

  event(name: string, options?: EventOptions<Record_>, block?: EventBlock<Record_>): void;
  event(name: string, block?: EventBlock<Record_>): void;
  event(
    name: string,
    options: EventOptions<Record_> | EventBlock<Record_> = {},
    block: EventBlock<Record_> | null = null,
  ): void {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    this.stateMachine.addEvent(name, options, block);

    const aasmName = this._name;
    const event = name;

    const methodName = this.isNamespace() ? `${name}_${this.namespace()}` : name;

    this.safelyDefineMethod(
      this.klass,
      camelized(`may_${methodName}`),
      function (this: FiringRecord, ...args: unknown[]) {
        return this.aasm(aasmName).mayFireEvent(event, ...args);
      },
    );

    this.safelyDefineMethod(
      this.klass,
      `${camelized(methodName)}Bang`,
      function (this: FiringRecord, ...args: unknown[]) {
        this.aasm(aasmName).currentEvent = `${name}!`;
        return this.aasmFireEvent(aasmName, event, { persist: true }, ...args);
      },
    );

    this.safelyDefineMethod(
      this.klass,
      camelized(methodName),
      function (this: FiringRecord, ...args: unknown[]) {
        this.aasm(aasmName).currentEvent = event;
        return this.aasmFireEvent(aasmName, event, { persist: false }, ...args);
      },
    );

    this.skipInstanceLevelValidation(event, name, aasmName, this.klass);
  }

  afterAllTransitions(...args: Callback<Record_>[]): unknown[] | null {
    const [callbacks, block] = blockArg(args);
    return this.stateMachine.addGlobalCallbacks("afterAllTransitions", callbacks, block);
  }

  afterAllTransactions(...args: Callback<Record_>[]): unknown[] | null {
    const [callbacks, block] = blockArg(args);
    return this.stateMachine.addGlobalCallbacks("afterAllTransactions", callbacks, block);
  }

  beforeAllTransactions(...args: Callback<Record_>[]): unknown[] | null {
    const [callbacks, block] = blockArg(args);
    return this.stateMachine.addGlobalCallbacks("beforeAllTransactions", callbacks, block);
  }

  beforeAllEvents(...args: Callback<Record_>[]): unknown[] | null {
    const [callbacks, block] = blockArg(args);
    return this.stateMachine.addGlobalCallbacks("beforeAllEvents", callbacks, block);
  }

  afterAllEvents(...args: Callback<Record_>[]): unknown[] | null {
    const [callbacks, block] = blockArg(args);
    return this.stateMachine.addGlobalCallbacks("afterAllEvents", callbacks, block);
  }

  errorOnAllEvents(...args: Callback<Record_>[]): unknown[] | null {
    const [callbacks, block] = blockArg(args);
    return this.stateMachine.addGlobalCallbacks("errorOnAllEvents", callbacks, block);
  }

  ensureOnAllEvents(...args: Callback<Record_>[]): unknown[] | null {
    const [callbacks, block] = blockArg(args);
    return this.stateMachine.addGlobalCallbacks("ensureOnAllEvents", callbacks, block);
  }

  get states(): State[] {
    return this.stateMachine.states;
  }

  get events(): Event[] {
    return Object.values(this.stateMachine.events);
  }

  humanEventName(event: string | Event): string {
    return new Localizer().humanEventName(this.klass, event);
  }

  get statesForSelect(): [string, string][] {
    return this.states.map((state) => state.forSelect());
  }

  fromStatesForState(state: string, options: { transition?: string } = {}): (string | null)[] {
    if (options.transition != null) {
      return this.stateMachine.events[options.transition]
        .transitionsToState(state)
        .map((transition) => transition.from);
    } else {
      return this.events
        .flatMap((e) => e.transitionsToState(state))
        .map((transition) => transition.from);
    }
  }

  /** @internal */
  private defaultColumn(): string {
    return this._name === "default" ? "aasm_state" : this._name;
  }

  /** @internal */
  private configure<K extends keyof AASMOptions>(key: K, defaultValue: Configuration[K]): void {
    if (Object.hasOwn(this._options, key)) {
      this.stateMachine.config[key] = this._options[key] as Configuration[K];
    } else if (this.stateMachine.config[key] === null) {
      this.stateMachine.config[key] = defaultValue;
    }
  }

  /** @internal */
  private safelyDefineMethod(
    klass: AASMClass,
    methodName: string,
    methodDefinition: (this: FiringRecord, ...args: unknown[]) => unknown,
  ): string {
    if (
      rbModMethodDefined(klass, methodName) &&
      !(
        rtest(this.stateMachine.config.enum) &&
        rbObjRespondTo(klass, "definedEnums") &&
        Object.keys((klass as AASMClass & { definedEnums: object }).definedEnums).length > 0
      )
    ) {
      if (!rtest(Configuration.hideWarnings)) {
        this.stateMachine.config.logger!.warn(`${klass.name}: overriding method '${methodName}'!`);
      }
    }

    return rbModDefineMethod(klass, methodName, methodDefinition);
  }

  /** @internal */
  protected isNamespace(): boolean {
    return rtest(this.stateMachine.config.namespace);
  }

  /** @internal */
  protected namespace(): string {
    if (this.stateMachine.config.namespace === true) {
      return this._name;
    } else {
      return this.stateMachine.config.namespace as string;
    }
  }

  /** @internal */
  private interpretStateArgs(args: unknown[]): [string[], StateOptions] {
    if (isPlainHash(args.at(-1)) && args.length === 2) {
      return [[args[0] as string], args.at(-1) as StateOptions];
    } else if (args.length > 0) {
      return [args as string[], {}];
    } else {
      throw new RuntimeError(`count not parse states: ${rbInspect(args)}`);
    }
  }

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  private skipInstanceLevelValidation(
    event: string,
    name: string,
    aasmName: string,
    klass: AASMClass,
  ): void {
    const methodName = this.isNamespace() ? `${name}_${this.namespace()}` : name;
    this.safelyDefineMethod(
      klass,
      `${camelized(`${methodName}_without_validation`)}Bang`,
      function (this: FiringRecord, ...args: unknown[]) {
        const { config } = StateMachineStore.fetch(rbObjClass(this), true).machine(aasmName)!;
        return Fiber.fork(Base.SKIP_VALIDATION_KEY, () => {
          const skipping = Fiber.get<ReadonlySet<Configuration>>(Base.SKIP_VALIDATION_KEY);
          Fiber.set(Base.SKIP_VALIDATION_KEY, new Set([...(skipping ?? []), config]));
          this.aasm(aasmName).currentEvent = `${name}!`;
          return this.aasmFireEvent(aasmName, event, { persist: true }, ...args);
        });
      },
    );
  }

  /** @internal */
  private setupTimestamps(aasmName: string): void {
    if (!rtest(this.stateMachine.config.timestamps)) return;

    (this as Base).afterAllTransitions((record: FiringRecord) => {
      const klass = record.constructor as AASMClass;
      if (rtest(klass.aasm(aasmName).stateMachine.config.timestamps)) {
        const column = `${record.aasm(aasmName).toState as string}_at`;
        if (rbObjRespondTo(record, `${column}=`) || Object.hasOwn(record, column)) {
          Reflect.set(record, column, Time.now());
        }
      }
    });
  }

  /** @internal */
  private setupNoDirectAssignment(aasmName: string): void {
    if (!rtest(this.stateMachine.config.noDirectAssignment)) return;

    const column = this.stateMachine.config.column!;
    const accessor = {
      get(this: AASMRecord): unknown {
        return rbCallSuper(this, accessor.get);
      },
      set(this: AASMRecord, stateName: unknown): void {
        const klass = this.constructor as AASMClass;
        if (rtest(klass.aasm(aasmName).stateMachine.config.noDirectAssignment)) {
          throw new NoDirectAssignmentError(
            "direct assignment of AASM column has been disabled (see AASM configuration for this class)",
          );
        } else {
          rbCallSuper(this, accessor.set, stateName);
        }
      },
    };
    const reader = Object.getOwnPropertyDescriptor(this.klass.prototype, column)?.get;
    rbModDefineMethod(this.klass, column, { get: reader ?? accessor.get, set: accessor.set });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Base, null, "AASM::Base"]]);
