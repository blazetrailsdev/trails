import { Hash, keys } from "@blazetrails/ruby-compat/hash";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { InvalidEvent } from "./error.js";
import type { Event } from "./event.js";
import type { Machine } from "./machine.js";
import { OptionsValidator } from "./options-validator.js";
import type { Transition } from "./transition.js";
import {
  AttributeTransitionCollection,
  TransitionCollection,
  type TransitionCollectionOptions,
} from "./transition-collection.js";

/** @noRailsEquivalent PERMANENT */
export interface InitializeStatesOptions {
  static?: boolean | "force" | null;
  dynamic?: boolean | "force" | null;
  to?: Record<string, unknown> | null;
}

export class MachineCollection extends Hash<string, Machine> {
  initializeStates<T = null>(
    object: object,
    options: InitializeStatesOptions = {},
    attributes: Record<string, unknown> | Map<string, unknown> = {},
    block: (() => T) | null = null,
  ): T | null {
    OptionsValidator.assertValidKeysBang(options, "static", "dynamic", "to");
    options = { static: true, dynamic: true, ...options };

    const result = block === null ? null : block();

    if (options.static) {
      for (const machine of this.values()) {
        if (machine.isDynamicInitialState()) continue;
        const force = options.static === "force" || !keys(attributes).includes(machine.attribute());
        machine.initializeState(object, { force, to: options.to });
      }
    }

    if (options.dynamic) {
      for (const machine of this.values()) {
        if (!machine.isDynamicInitialState()) continue;
        machine.initializeState(object, { force: options.dynamic === "force", to: options.to });
      }
    }

    return result;
  }

  async fireEvents(object: object, ...events: (string | boolean)[]): Promise<unknown> {
    const runAction = typeof events.at(-1) === "boolean" ? (events.pop() as boolean) : true;

    const transitions: (Transition | null)[] = [];
    for (const eventName of events as string[]) {
      let event: Event | null = null;
      for (const machine of this.values()) {
        event = machine.events.get(eventName, "qualifiedName");
        if (event !== null) break;
      }

      if (event === null) throw new InvalidEvent(object, eventName);

      const transition = await event.transitionFor(object);
      event.recordRefusal(
        object,
        transition !== null ? null : await event.refusalWithoutTransition(object),
      );
      if (transition === null) await event.onFailure(object);
      transitions.push(transition);
    }

    if (transitions.every((transition) => transition !== null)) {
      return new TransitionCollection(transitions, {
        useTransactions: this.resolveUseTransactions(),
        actions: runAction,
      }).perform();
    } else {
      return false;
    }
  }

  async transitions(
    object: object,
    action: string,
    options: TransitionCollectionOptions = {},
  ): Promise<AttributeTransitionCollection> {
    const transitions: (Transition | false)[] = [];
    for (const machine of this.values()) {
      if (machine.action !== action) continue;
      const transition = await machine.events.attributeTransitionFor(object, true);
      if (transition !== null) transitions.push(transition);
    }
    return new AttributeTransitionCollection(transitions, {
      useTransactions: this.resolveUseTransactions(),
      ...options,
    });
  }

  /** @internal */
  protected resolveUseTransactions(): boolean | null {
    let useTransactions: boolean | null = null;
    for (const machine of this.values()) {
      if (useTransactions !== null && useTransactions !== machine.useTransactions) {
        throw new RuntimeError(
          "Encountered mismatched use_transactions configurations for multiple state_machines",
        );
      }
      useTransactions = machine.useTransactions;
    }
    return useTransactions;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => MachineCollection, null, "StateMachines::MachineCollection"]]);
