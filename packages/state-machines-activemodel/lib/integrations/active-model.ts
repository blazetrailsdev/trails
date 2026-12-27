import { ActiveModel as ActiveModelNamespace } from "@blazetrails/activemodel";
import { Validations } from "@blazetrails/activemodel/validations";
import { I18n, humanize, pluralize, underscore } from "@blazetrails/activesupport";
import {
  classModule,
  constSet,
  include,
  isModuleIncluded,
  rbCallSuper,
} from "@blazetrails/ruby-compat/include";
import type { Callback, CallbackType, Terminator } from "@blazetrails/state-machines/callback";
import type { Event } from "@blazetrails/state-machines/event";
import type { HelperMethod } from "@blazetrails/state-machines/helper-module";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Base } from "@blazetrails/state-machines/integrations/base";
import type { Machine } from "@blazetrails/state-machines/machine";
import type { MessageValues } from "@blazetrails/state-machines/machine/integration";
import type { CallbackOptions } from "@blazetrails/state-machines/machine/parsing";
import type { MachineClass, StateName } from "@blazetrails/state-machines/namespaces";
import type { State } from "@blazetrails/state-machines/state";
import { VERSION } from "./active-model/version.js";

type ModelClass = MachineClass & typeof import("@blazetrails/activemodel").Model;

type ModelRecord = InstanceType<typeof import("@blazetrails/activemodel").Model>;

export interface ActiveModel extends Omit<
  Machine,
  | "addCallback"
  | "addEvents"
  | "addStates"
  | "callbackTerminator"
  | "defineActionHelpers"
  | "defineStateAccessor"
  | "defineStateInitializer"
  | "errorsFor"
  | "invalidate"
  | "reset"
> {
  /** @internal */
  _callbackTerminator?: Terminator;
}

export class ActiveModel {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION = VERSION;

  /** @noRailsEquivalent PERMANENT */
  declare static readonly defaults: Record<string, unknown>;
  /** @internal */
  static readonly _defaults: Record<string, unknown> = {};

  /** @noRailsEquivalent PERMANENT */
  static readonly StateInitializer = {};

  static matchingAncestors(): readonly object[] {
    return [ActiveModelNamespace, Validations];
  }

  invalidate(
    object: ModelRecord,
    attribute: string,
    message: string,
    values: MessageValues = [],
  ): void {
    if (!this.isSupportsValidations()) return;

    attribute = this.attribute(attribute);
    const options = Object.fromEntries(values);

    const defaultOptions = this.defaultErrorMessageOptions(object, attribute, message);
    object.errors.add(attribute, `:${underscore(message)}`, { ...options, ...defaultOptions });
  }

  errorsFor(object: ModelRecord): string {
    return object.errors.isEmpty() ? "Transition halted" : object.errors.fullMessages.join(", ");
  }

  reset(object: ModelRecord): void {
    if (this.isSupportsValidations()) object.errors.clear();
  }

  async aroundValidation(object: object, block: () => unknown): Promise<unknown> {
    const transitions = await (object.constructor as MachineClass).stateMachines.transitions(
      object,
      this.action!,
      { after: false },
    );
    return transitions.perform(block);
  }

  /** @internal */
  defineStateInitializer(): void {
    include(this.ownerClass, ActiveModel.StateInitializer);
  }

  /** @internal */
  isSupportsValidations(): boolean {
    return isModuleIncluded(this.ownerClass, Validations);
  }

  /** @internal */
  isRunsValidationsOnAction(): boolean {
    return false;
  }

  /** @internal */
  callbackTerminator(): Terminator {
    return (this._callbackTerminator ??= (result) => result === false);
  }

  /** @internal */
  i18nScope(klass: ModelClass): string {
    return klass.i18nScope;
  }

  /** @internal */
  defaultErrorMessageOptions(
    _object: object,
    _attribute: string,
    message: string,
  ): { message: string | undefined } {
    return { message: this._messages[message] };
  }

  /** @internal */
  translate(klass: ModelClass, key: string, value: StateName): string {
    const ancestors = this.ancestorsFor(klass);
    const group = pluralize(key);
    value = value !== null ? String(value) : "nil";

    const translations = ancestors.map(
      (ancestor) => `:${underscore(ancestor.modelName.toString())}.${this.name}.${group}.${value}`,
    );
    translations.push(
      ...ancestors.map(
        (ancestor) => `:${underscore(ancestor.modelName.toString())}.${group}.${value}`,
      ),
    );
    translations.push(
      `:${this.name}.${group}.${value}`,
      `:${group}.${value}`,
      humanize(value).toLowerCase(),
    );
    return I18n.translate(translations.shift()!.slice(1), {
      default: translations,
      scope: [this.i18nScope(klass), "state_machines"],
    }) as string;
  }

  /** @internal */
  ancestorsFor(klass: ModelClass): ReturnType<ModelClass["lookupAncestors"]> {
    return klass.lookupAncestors();
  }

  /** @internal */
  defineStateAccessor(): void {
    const name = this.name;

    if (!this.isSupportsValidations()) return;

    (this.ownerClass as ModelClass).validatesEach([this.attribute()], (object) => {
      const machine = (object.constructor as unknown as MachineClass).stateMachine(name);
      if (machine.states.match(object) === null) machine.invalidate(object, "state", "invalid");
    });
  }

  /** @internal */
  defineActionHelpers(): void {
    rbCallSuper(this, ActiveModel.prototype.defineActionHelpers);
    if (this.isRunsValidationsOnAction()) this.defineValidationHook();
  }

  /** @internal */
  defineValidationHook(): void {
    (this.ownerClass as ModelClass).setCallback("validation", "around", this, { prepend: true });
  }

  /** @internal */
  addCallback(type: CallbackType, options: CallbackOptions, block: HelperMethod | null): Callback {
    options.terminator = this.callbackTerminator();
    return rbCallSuper(this, ActiveModel.prototype.addCallback, type, options, block) as Callback;
  }

  /** @internal */
  addStates(newStates: readonly StateName[]): State[] {
    const states = rbCallSuper(this, ActiveModel.prototype.addStates, newStates) as State[];
    for (const newState of states) this.applyDefaultHumanName(newState, "state");
    return states;
  }

  /** @internal */
  addEvents(newEvents: readonly string[]): Event[] {
    const events = rbCallSuper(this, ActiveModel.prototype.addEvents, newEvents) as Event[];
    for (const newEvent of events) this.applyDefaultHumanName(newEvent, "event");
    return events;
  }

  /** @internal */
  applyDefaultHumanName(node: State | Event, scope: "state" | "event"): void {
    const defaultHumanName = node.name !== null ? node.name.replaceAll("_", " ") : "nil";
    if (node.humanName() !== defaultHumanName) return;

    node.setHumanName((obj: State | Event, klass: object) =>
      this.translate(klass as ModelClass, scope, obj.name),
    );
  }
}
include(ActiveModel, Base);
constSet(Integrations, "ActiveModel", ActiveModel);
Integrations.register(ActiveModel);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ActiveModel, null, "StateMachines::Integrations::ActiveModel"]]);
