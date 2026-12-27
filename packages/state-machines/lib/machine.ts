import { fetch } from "@blazetrails/ruby-compat/hash";
import { extend, include, type Included } from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import type { Callback } from "./callback.js";
import { EvalHelpers } from "./eval-helpers.js";
import type { Event } from "./event.js";
import { EventCollection } from "./event-collection.js";
import {
  HelperModule,
  type HelperAccessor,
  type HelperMethod,
  type HelperScope,
} from "./helper-module.js";
import { Integrations } from "./integrations.js";
import type { IntegrationModule } from "./integrations/base.js";
import { ActionHooks } from "./machine/action-hooks.js";
import { Callbacks } from "./machine/callbacks.js";
import { ClassMethods, type Messages } from "./machine/class-methods.js";
import { Configuration, type MachineBlock, type MachineOptions } from "./machine/configuration.js";
import {
  EventMethods,
  type EventArgument,
  type EventBlock,
  type EventOptions,
} from "./machine/event-methods.js";
import { HelperGenerators } from "./machine/helper-generators.js";
import { Integration, type MessageValues } from "./machine/integration.js";
import { Parsing } from "./machine/parsing.js";
import { Rendering } from "./machine/rendering.js";
import { Scoping } from "./machine/scoping.js";
import { StateMethods, type StateArgument, type StateBlock } from "./machine/state-methods.js";
import { Utilities } from "./machine/utilities.js";
import { MatcherHelpers } from "./matcher-helpers.js";
import { StateMachines, type MachineClass, type StateName } from "./namespaces.js";
import { OptionsValidator } from "./options-validator.js";
import type { State, StateOptions } from "./state.js";
import { StateCollection } from "./state-collection.js";
import type { DrawOptions, Renderer } from "./stdio-renderer.js";

export interface Machine
  extends
    Included<typeof EvalHelpers>,
    Readonly<typeof MatcherHelpers>,
    Included<typeof Utilities>,
    Included<typeof Parsing>,
    Included<typeof HelperGenerators>,
    Included<typeof ActionHooks>,
    Included<typeof Scoping>,
    Included<Omit<typeof Configuration, "ownerClass">>,
    Included<Omit<typeof StateMethods, "state" | "otherStates">>,
    Included<Omit<typeof EventMethods, "event" | "on">>,
    Included<typeof Callbacks>,
    Included<typeof Rendering>,
    Included<Omit<typeof Integration, "defaultMessages">> {
  /** @internal */
  _ownerClass: MachineClass;
  /** @internal */
  _attribute: string;
  /** @internal */
  _initialState?: unknown;
  /** @internal */
  _renderer?: Renderer;
  state(name: StateName, options: Omit<StateOptions, "initial">, block?: StateBlock): State;
  state(name: StateName, block?: StateBlock): State;
  state(...names: StateArgument[]): State | State[];
  otherStates(...names: StateArgument[]): State | State[];
  event(name: string, options: EventOptions, block?: EventBlock): Event;
  event(name: string, block?: EventBlock): Event;
  event(...names: EventArgument[]): Event | Event[];
  on(name: string, options: EventOptions, block?: EventBlock): Event;
  on(name: string, block?: EventBlock): Event;
  on(...names: EventArgument[]): Event | Event[];
}

export class Machine {
  static ignoreMethodConflicts = false;
  declare static defaultMessages: Messages;
  declare static renderer: Renderer;
  declare static findOrCreate: typeof ClassMethods.findOrCreate;
  declare static draw: typeof ClassMethods.draw;
  declare static assertExtensionsLoadedBang: typeof ClassMethods.assertExtensionsLoadedBang;
  declare static replaceMessages: typeof ClassMethods.replaceMessages;

  declare ownerClass: MachineClass;
  readonly name: string;
  readonly action: string | null;
  readonly namespace: string | null;
  readonly useTransactions: boolean | null;
  readonly integrationOptions: Readonly<Record<string, unknown>>;
  /** @internal */
  _events: EventCollection;
  /** @internal */
  _states: StateCollection;
  /** @internal */
  _callbacks: Record<"before" | "after" | "failure", Callback[]>;
  /** @internal */
  _actionHookDefined: boolean;
  /** @internal */
  _isInitializeState: boolean | null;
  /** @internal */
  declare _helperModules: Record<HelperScope, HelperModule>;
  private _integration: IntegrationModule | null;
  /** @internal */
  _messages: Messages;

  /** @inlinedFrom StateMachines::Machine::Configuration#initialize state-machines/v0.306.0/lib/state_machines/machine/configuration.rb:7-67 */
  constructor(
    ownerClass: object,
    name: string | MachineOptions | MachineBlock | null = null,
    options: MachineOptions | MachineBlock | null = null,
    block: MachineBlock | null = null,
  ) {
    if (typeof name === "function") {
      block = name;
      name = null;
    } else if (typeof options === "function") {
      block = options;
      options = null;
    }
    if (name !== null && typeof name === "object") {
      options = name;
      name = null;
    }
    options = { ...options };

    this._integration = Object.hasOwn(options, "integration")
      ? options.integration
        ? Integrations.findByName(options.integration)
        : null
      : Integrations.match(ownerClass);

    const klass = this.constructor as typeof Machine;
    let validKeys = this.creationOptions();
    if (this._integration) {
      validKeys = [...validKeys, ...this._integration.integrationOptions()];
    }
    const unknownKeys = (): string[] =>
      Object.keys(options as MachineOptions).filter((key) => !validKeys.includes(key));
    klass.assertExtensionsLoadedBang(unknownKeys());
    OptionsValidator.assertValidKeysBang(options, ...validKeys);

    if (this._integration) {
      extend(this, this._integration);
      options = { ...this._integration.defaults, ...options };
      klass.assertExtensionsLoadedBang(unknownKeys());
    }

    options = { useTransactions: true, initialize: true, ...options };

    this.name = name ?? "state";
    this.assertIvarNameBang(this.name, "state machine name");
    this._attribute = options.attribute ?? this.name;
    this._events = new EventCollection(this);
    this._states = new StateCollection(this);
    this._callbacks = { before: [], after: [], failure: [] };
    this.namespace = options.namespace ?? null;
    this._messages = options.messages ?? {};
    this.action = options.action ?? null;
    this.useTransactions = options.useTransactions ?? null;
    this._isInitializeState = options.initialize ?? null;
    this._actionHookDefined = false;
    const integrationOptions = this._integration?.integrationOptions() ?? [];
    this.integrationOptions = Object.freeze(
      Object.fromEntries(
        Object.entries(options).filter(([key]) => integrationOptions.includes(key)),
      ),
    );
    this.ownerClass = ownerClass as MachineClass;

    this.addSiblingMachineConfigs();

    this.defineHelpers();
    this.defineScopes(options.plural ?? null);
    this.afterInitialize();

    block?.(this);
    this.afterDefinition(options);
    if (this.siblingMachines().length === 0) this.setInitialState(options.initial);
  }

  get events(): EventCollection {
    return this._events;
  }

  get states(): StateCollection {
    return this._states;
  }

  get callbacks(): Record<"before" | "after" | "failure", Callback[]> {
    return this._callbacks;
  }

  defineHelper(scope: HelperScope, method: string, block: HelperMethod | HelperAccessor): void {
    const helperModule = fetch<HelperModule>(this._helperModules, scope);

    const conflictingAncestor = (this.constructor as typeof Machine).ignoreMethodConflicts
      ? null
      : this.ownerClassAncestorHasMethod(scope, method);
    if (conflictingAncestor !== null) {
      warn(this.methodConflictMessage(scope, method, conflictingAncestor));
    } else {
      const { name } = this;
      const machineFor = (receiver: object): Machine =>
        ((scope === "instance" ? receiver.constructor : receiver) as MachineClass).stateMachine(
          name,
        );
      if (typeof block === "function") {
        helperModule.defineMethod(method, function (this: object, ...args) {
          return block(machineFor(this), this, ...args);
        });
      } else {
        const { get, set } = block;
        const accessor: PropertyDescriptor = {};
        if (get) {
          accessor.get = function (this: object) {
            return get(machineFor(this), this);
          };
        }
        if (set) {
          accessor.set = function (this: object, value) {
            set(machineFor(this), this, value);
          };
        }
        helperModule.defineMethod(method.replace(/=$/, ""), accessor);
      }
    }
  }

  invalidate(
    _object: object,
    _attribute: string,
    _message: string,
    _values: MessageValues = [],
  ): void {}

  errorsFor(_object: object): string {
    return "";
  }

  reset(_object: object): void {}

  generateMessage(name: string, values: MessageValues = []): string {
    const message =
      this._messages[name] ?? (this.constructor as typeof Machine).defaultMessages[name];

    if ((message.match(/%./g) ?? []).some((match) => match !== "%%")) {
      return format(message, ...values.map((value) => value.at(-1)));
    } else {
      return message;
    }
  }

  withinTransaction(object: object, block: () => unknown): unknown {
    if (this.useTransactions) {
      return this.transaction(object, block);
    } else {
      return block();
    }
  }

  get renderer(): Renderer {
    return (this.constructor as typeof Machine).renderer;
  }

  draw(options: DrawOptions = {}): unknown {
    return this.renderer.drawMachine(this, options);
  }

  isActionHook(selfOnly = false): boolean {
    return (
      this._actionHookDefined ||
      (!selfOnly &&
        [...this.ownerClass.stateMachines.values()].some(
          (machine) =>
            machine.action === this.action && machine !== this && machine.isActionHook(true),
        ))
    );
  }

  claimsTransitions(): boolean {
    return false;
  }

  creationOptions(): readonly string[] {
    return [
      "attribute",
      "initial",
      "initialize",
      "action",
      "plural",
      "namespace",
      "integration",
      "messages",
      "useTransactions",
    ];
  }

  reopenOptions(): readonly string[] {
    return ["initial"];
  }

  reopen(options: MachineOptions): void {
    if (Object.hasOwn(options, "initial")) this.setInitialState(options.initial);
  }

  /** @internal */
  afterInitialize(): void {}

  /** @internal */
  afterDefinition(_options: MachineOptions): void {}

  /** @internal */
  transaction(_object: object, block: () => unknown): unknown {
    return block();
  }

  /** @internal */
  ownerClassAttributeDefault(): unknown {
    return null;
  }

  /** @internal */
  ownerClassAttributeDefaultMatches(state: State): boolean {
    return state.matches(this.ownerClassAttributeDefault());
  }
}

StateMachines.Machine = Machine;
extend(Machine, ClassMethods);
include(Machine, EvalHelpers);
include(Machine, MatcherHelpers);
include(Machine, Utilities);
include(Machine, Parsing);
include(Machine, HelperGenerators);
include(Machine, ActionHooks);
include(Machine, Scoping);
include(Machine, Configuration);
include(Machine, StateMethods);
include(Machine, EventMethods);
include(Machine, Callbacks);
include(Machine, Rendering);
include(Machine, Integration);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Machine, null, "StateMachines::Machine"]]);
