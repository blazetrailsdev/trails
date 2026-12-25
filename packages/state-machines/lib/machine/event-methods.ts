import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { isPlainHash, rbInspect } from "@blazetrails/ruby-compat/object";
import { splitConditions, type Branch } from "../branch.js";
import type { Event } from "../event.js";
import type { Machine } from "../machine.js";
import { Matcher } from "../matcher.js";
import type { TransitionConditions, TransitionRequirements } from "../namespaces.js";
import { OptionsValidator } from "../options-validator.js";
import { PathCollection, type PathRequirements } from "../path-collection.js";
import type { HumanName } from "../state.js";
import { symInspect } from "../sym-inspect.js";

/** @noRailsEquivalent PERMANENT */
export interface EventOptions {
  humanName?: HumanName<Event> | null;
}

/** @noRailsEquivalent PERMANENT */
export type EventBlock = (event: Event) => unknown;

/** @noRailsEquivalent PERMANENT */
export type EventArgument = string | Matcher | EventOptions | EventBlock;

export const EventMethods = {
  event(this: Machine, ...names: EventArgument[]): Event | Event[] {
    const block = typeof names.at(-1) === "function" ? (names.pop() as EventBlock) : null;
    const options = isPlainHash(names.at(-1)) ? (names.pop() as EventOptions) : {};
    OptionsValidator.assertValidKeysBang(options, "humanName");

    if (block !== null) this._events.context(names, block);

    let events: Event[];
    if (names[0] instanceof Matcher) {
      if (Object.keys(options).length > 0) {
        throw new ArgumentError(
          `Cannot configure events when using matchers (using ${optionsInspect(options)})`,
        );
      }

      events = this.addEvents(names[0].values as string[]);
    } else {
      events = this.addEvents(names as string[]);

      for (const event of events) {
        if ("humanName" in options) event.setHumanName(options.humanName!);

        this.addStates(event.knownStates);
      }
    }

    return events.length === 1 ? events[0] : events;
  },

  on(this: Machine, ...names: EventArgument[]): Event | Event[] {
    return EventMethods.event.call(this, ...names);
  },

  /** @missingRailsArgs transition — PERMANENT */
  transition(
    this: Machine,
    options: TransitionRequirements,
    conditions: TransitionConditions | null = null,
  ): Branch | Branch[] {
    const [requirements, given] =
      conditions?.on == null
        ? splitConditions<TransitionConditions>(options, conditions, ["on"])
        : [options, conditions];
    const { on, ...rest } = given;
    if (on == null) throw new ArgumentError("Must specify :on event");

    const branches: Branch[] = [];
    this.event(...([on].flat() as string[]), (event) => {
      const source =
        options instanceof Map || !(requirements instanceof Map)
          ? requirements
          : Object.fromEntries(requirements as Map<string, never>);
      branches.push(event.transition(source as TransitionRequirements, rest));
    });

    return branches.length === 1 ? branches[0] : branches;
  },

  async pathsFor(
    this: Machine,
    object: object,
    requirements: PathRequirements = {},
  ): Promise<PathCollection> {
    return PathCollection.new(object, this, requirements);
  },
};

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function optionsInspect(options: object): string {
  return `{${Object.entries(options)
    .map(([key, value]) => `${symInspect(key)}=>${rbInspect(value ?? null)}`)
    .join(", ")}}`;
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EventMethods, null, "StateMachines::Machine::EventMethods"]]);
