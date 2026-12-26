import type { Base } from "@blazetrails/activerecord";
import { Base as ActiveRecordBase } from "@blazetrails/activerecord";
import { underscore } from "@blazetrails/activesupport";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { Transition } from "@blazetrails/state-machines/transition";
import type { ActiveRecord } from "./backend/active-record.js";
import type { InitialTransition } from "./journal.js";

/** @noRailsEquivalent PERMANENT */
export interface BackendOptions {
  context?: string | readonly string[] | null;
  as?: string;
  dependent?: string;
}

/** @noRailsEquivalent PERMANENT */
export type Fields = Record<string, unknown>;

export class Backend {
  /** @noRailsEquivalent PERMANENT */
  declare static ActiveRecord: typeof ActiveRecord;

  transitionClass: typeof Base | string;
  ownerClass: typeof Base;
  options: BackendOptions;

  constructor(
    transitionClass: typeof Base | string,
    ownerClass: typeof Base,
    options: BackendOptions = {},
  ) {
    this.transitionClass = transitionClass;
    this.ownerClass = ownerClass;
    this.options = options;
  }

  async log(object: object, transition: Transition | InitialTransition): Promise<unknown> {
    const fields = await this.transitionFields(object, transition);
    for (const field of [this.options.context ?? []].flat()) {
      fields[underscore(field)] = await this.resolveContext(object, field, transition);
    }

    return this.persist(object, fields);
  }

  static createFor(
    transitionClass: typeof Base | string,
    ownerClass: typeof Base,
    options: BackendOptions = {},
  ): ActiveRecord {
    if (
      typeof transitionClass !== "string" &&
      !rbModAncestors(transitionClass).includes(ActiveRecordBase)
    ) {
      throw new RuntimeError(
        "Only ActiveRecord is supported. transition_class must inherit from ActiveRecord::Base.",
      );
    }

    return new Backend.ActiveRecord(transitionClass, ownerClass, options);
  }

  isNewRecord(object: Base): boolean {
    return object.isNewRecord();
  }

  /** @internal */
  protected transitionFields(
    _object: object,
    transition: Transition | InitialTransition,
  ): Fields | Promise<Fields> {
    const namespace =
      transition.machine !== null ? transition.machine.namespace : transition.namespace;
    const fields = {
      namespace,
      event: transition.event,
      from: transition.from,
      to: transition.to,
    };
    return Object.fromEntries(Object.entries(fields).filter(([, value]) => value != null));
  }

  /** @internal */
  protected persist(_object: object, _fields: Fields): unknown {
    throw new RuntimeError("Not implemented. Implement in a subclass.");
  }

  /** @internal */
  protected resolveContext(
    object: object,
    context: string,
    transition: Transition | InitialTransition,
  ): unknown {
    if (rbObjMethod(object, context).arity() === 0) {
      return rbFSend(object, context);
    } else {
      return rbFSend(object, context, transition);
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Backend, null, "StateMachines::AuditTrail::Backend"]]);
