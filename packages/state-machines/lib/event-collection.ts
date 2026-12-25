import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { rbObjClass, rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import type { Event } from "./event.js";
import type { Machine } from "./machine.js";
import type { StateName } from "./namespaces.js";
import { NodeCollection } from "./node-collection.js";
import type { Transition } from "./transition.js";
import { TransitionCollection } from "./transition-collection.js";

/** @noRailsEquivalent PERMANENT */
export interface EventRequirements {
  from?: StateName;
  to?: StateName;
  on?: string;
  guard?: boolean;
}

export class EventCollection extends NodeCollection<Event, (event: Event) => unknown> {
  constructor(machine: Machine) {
    super(machine, { index: ["name", "qualifiedName"] });
  }

  async validFor(object: object, requirements: EventRequirements = {}): Promise<Event[]> {
    const events = [];
    for (const event of this.match(requirements)) {
      if (await event.canFire(object, requirements)) events.push(event);
    }
    return events;
  }

  async transitionsFor(
    object: object,
    requirements: EventRequirements = {},
  ): Promise<Transition[]> {
    const transitions = [];
    for (const event of this.match(requirements)) {
      const transition = await event.transitionFor(object, requirements);
      if (transition !== null) transitions.push(transition);
    }
    return transitions;
  }

  /** @missingRailsName class — PERMANENT */
  async attributeTransitionFor(
    object: object,
    invalidate = false,
  ): Promise<Transition | false | null> {
    const machine = this.machine;
    if (machine.action === null) return null;

    let transition = machine.read(object, "eventTransition") as Transition | null;

    if (transition === null) {
      const transitionsByMachine = rbObjIvarGet(
        object,
        "@_state_machine_event_transitions",
      ) as Record<string, Transition> | null;
      if (transitionsByMachine) transition = transitionsByMachine[machine.name] ?? null;
    }

    if (transition !== null) return transition;

    const eventName = machine.read(object, "event") as string | null;
    if (eventName === null) return null;

    const event = this.get(eventName, "name");
    if (event !== null) {
      transition = await event.transitionFor(object);
      if (transition !== null) return transition;

      if (invalidate) {
        const reason = await event.refusalWithoutTransition(object);
        event.recordRefusal(object, reason);
        TransitionCollection.reportNestedRefusal(object, reason);
        machine.invalidate(object, "event", "invalidEvent", [
          ["state", machine.states.matchBang(object).humanName(rbObjClass(object))],
        ]);
      }

      return false;
    } else {
      if (invalidate) machine.invalidate(object, "event", "invalid");
      return false;
    }
  }

  /** @internal */
  private match(requirements: EventRequirements): Iterable<Event> {
    if (requirements?.on == null) return this._nodes;
    return [this.fetch(hashDelete(requirements, "on"))];
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EventCollection, null, "StateMachines::EventCollection"]]);
