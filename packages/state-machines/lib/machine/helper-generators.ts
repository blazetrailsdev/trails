import { capitalized } from "../sym-inspect.js";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import {
  rbObjClass,
  camelized,
  rbModAttrReader,
  rbModAttrWriter,
} from "@blazetrails/ruby-compat/object";
import type { EventRequirements } from "../event-collection.js";
import { isSuperDefined, type HelperMethod } from "../helper-module.js";
import type { Machine } from "../machine.js";
import type { MachineClass, StateName } from "../namespaces.js";
import type { PathRequirements } from "../path-collection.js";

export const HelperGenerators = {
  /** @internal */
  defineHelpers(this: Machine): void {
    this.defineStateAccessor();
    this.defineStatePredicate();
    this.defineEventHelpers();
    this.definePathHelpers();
    if (this.isDefineActionHelpers()) this.defineActionHelpers();
    this.defineNameHelpers();
  },

  /**
   * @internal
   * @missingRailsCall define_helper — PERMANENT
   */
  defineStateInitializer(this: Machine): void {},

  /** @internal */
  defineStateAccessor(this: Machine): void {
    const attribute = this.attribute();
    const reader = !this.ownerClassAncestorHasMethod("instance", attribute);
    const writer = !this.ownerClassAncestorHasMethod("instance", `${attribute}=`);

    if (!this.isIvarName(attribute)) {
      if (
        this.ownerClassHasMethod("instance", attribute) &&
        this.ownerClassHasMethod("instance", `${attribute}=`)
      ) {
        return;
      }

      this.raiseInvalidIvarName(attribute, "state machine attribute");
    }

    const { table } = this._helperModules.instance;
    if (reader) rbModAttrReader(table, attribute);
    if (writer) rbModAttrWriter(table, attribute);
  },

  /** @internal */
  defineStatePredicate(this: Machine): void {
    const machineName = this.name;
    const method = `is${capitalized(camelized(this.name))}`;
    const callSuper = this.ownerClassAncestorHasMethod("instance", method);

    const predicate: HelperMethod = function (this: object, ...args) {
      if (args.length === 0 && (callSuper || isSuperDefined(this, predicate, method))) {
        return rbCallSuper(this, predicate);
      } else {
        return (this.constructor as MachineClass)
          .stateMachine(machineName)
          .states.matches(this, ...(args as [StateName]));
      }
    };
    Object.defineProperty(predicate, "name", { value: method });
    this._helperModules.instance.defineMethod(method, predicate);
  },

  /** @internal */
  defineEventHelpers(this: Machine): void {
    this.defineHelper(
      "instance",
      this.attribute("events"),
      async (machine: Machine, object: object, requirements?: EventRequirements) =>
        (await machine.events.validFor(object, requirements)).map((event) => event.name),
    );

    this.defineHelper(
      "instance",
      this.attribute("transitions"),
      (machine: Machine, object: object, requirements?: EventRequirements) =>
        machine.events.transitionsFor(object, requirements),
    );

    this.defineHelper(
      "instance",
      `fire${capitalized(this.attribute("event"))}`,
      (machine: Machine, object: object, event: string, ...args: unknown[]) =>
        machine.events.fetch(event).fire(object, ...args),
    );

    if (this.action === null) return;

    const eventAttribute = this.attribute("event");
    this.defineHelper("instance", eventAttribute, {
      get: (machine: Machine, object: object) => {
        const event = machine.read(object, "event", true) as string | null;
        return event !== null && event !== "" ? event : null;
      },
    });

    this.defineHelper("instance", `${eventAttribute}=`, {
      set: (machine: Machine, object: object, value: unknown) => {
        machine.write(object, "event", value, true);
      },
    });

    const eventTransitionAttribute = this.attribute("event_transition");
    const { table } = this._helperModules.instance;
    rbModAttrReader(table, eventTransitionAttribute);
    rbModAttrWriter(table, eventTransitionAttribute);
  },

  /** @internal */
  definePathHelpers(this: Machine): void {
    this.defineHelper(
      "instance",
      this.attribute("paths"),
      (machine: Machine, object: object, requirements?: PathRequirements) =>
        machine.pathsFor(object, requirements),
    );
  },

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  defineNameHelpers(this: Machine): void {
    this.defineHelper(
      "class",
      `human${capitalized(this.attribute("name"))}`,
      (machine: Machine, klass: object, state: StateName) =>
        machine.states.fetch(state).humanName(klass),
    );

    this.defineHelper(
      "class",
      `human${capitalized(this.attribute("event_name"))}`,
      (machine: Machine, klass: object, event: string) =>
        machine.events.fetch(event).humanName(klass),
    );

    this.defineHelper("instance", this.attribute("name"), {
      get: (machine: Machine, object: object) => machine.states.matchBang(object).name,
    });

    this.defineHelper("instance", `human${capitalized(this.attribute("name"))}`, {
      get: (machine: Machine, object: object) =>
        machine.states.matchBang(object).humanName(rbObjClass(object)),
    });
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => HelperGenerators, null, "StateMachines::Machine::HelperGenerators"]]);
