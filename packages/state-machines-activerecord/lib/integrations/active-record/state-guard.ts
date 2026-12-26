import type { Base } from "@blazetrails/activerecord";
import { markModuleObject } from "@blazetrails/ruby-compat/classpath";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { fetch } from "@blazetrails/ruby-compat/hash";
import {
  classModule,
  include,
  inherited,
  isModuleIncluded,
  prepend,
  rbCallSuper,
  rbModAncestors,
  reopenable,
} from "@blazetrails/ruby-compat/include";
import {
  rbModDefineMethod,
  rbObjIvarDefined,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRemoveInstanceVariable,
  rbSingletonClass,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Set } from "@blazetrails/ruby-compat/set";
import { isSuperDefined } from "@blazetrails/state-machines/helper-module";
import type { Machine } from "@blazetrails/state-machines/machine";
import type { MachineClass } from "@blazetrails/state-machines/namespaces";
import { DirectStateAssignment, PendingStateEvent } from "./errors.js";

type RecordClass = MachineClass & typeof Base;

interface Inheritable {
  [inherited](subclass: object): void;
}

export class RecordMethods {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  writeAttribute(this: Base, attrName: string, value: unknown): unknown {
    StateGuard.checkWriteBang(
      this,
      fetch((this.constructor as RecordClass).attributeAliases, attrName, attrName),
      value,
    );
    return rbCallSuper(this, RecordMethods.prototype.writeAttribute, attrName, value);
  }

  _writeAttribute(this: Base, attrName: string, value: unknown): unknown {
    StateGuard.checkWriteBang(this, attrName, value);
    return rbCallSuper(this, RecordMethods.prototype._writeAttribute, attrName, value);
  }

  becomes(this: Base, klass: typeof Base): Base {
    StateGuard.ensureNoQueuedWorkBang(this);
    const became = rbCallSuper(this, RecordMethods.prototype.becomes, klass) as Base;
    StateGuard.copyAuthorizations(this, became);
    return became;
  }

  initializeDup(this: Base, other: Base): void {
    const legitimate = StateGuard.legitimateStates(other);
    rbCallSuper(this, RecordMethods.prototype.initializeDup, other);
    if (rbObjIvarDefined(this, StateGuard.AUTHORIZED_WRITES)) {
      rbObjRemoveInstanceVariable(this, StateGuard.AUTHORIZED_WRITES);
    }
    rbObjIvarSet(this, StateGuard.AUTHORIZED_STATES, legitimate);
  }

  async reload(this: Base, ...args: unknown[]): Promise<unknown> {
    const result = await rbCallSuper(this, RecordMethods.prototype.reload, ...args);
    StateGuard.forget(this);
    return result;
  }

  changesApplied(this: Base): void {
    rbCallSuper(this, RecordMethods.prototype.changesApplied);
    StateGuard.forget(this);
  }

  clearChangesInformation(this: Base): void {
    rbCallSuper(this, RecordMethods.prototype.clearChangesInformation);
    StateGuard.forget(this);
  }

  /** @internal */
  "attribute="(this: Base, attrName: string, value: unknown): unknown {
    StateGuard.checkWriteBang(this, attrName, value);
    return rbCallSuper(this, RecordMethods.prototype["attribute="], attrName, value);
  }

  /** @internal */
  async createOrUpdate(this: Base, ...args: unknown[]): Promise<unknown> {
    StateGuard.verifyPersistableBang(this);
    return rbCallSuper(this, RecordMethods.prototype.createOrUpdate, ...args);
  }

  /** @internal */
  async _createRecord(this: Base, ...args: unknown[]): Promise<unknown> {
    StateGuard.verifyPersistableBang(this);
    return rbCallSuper(this, RecordMethods.prototype._createRecord, ...args);
  }

  /** @internal */
  async _updateRecord(this: Base, ...args: unknown[]): Promise<unknown> {
    StateGuard.verifyPersistableBang(this);
    return rbCallSuper(this, RecordMethods.prototype._updateRecord, ...args);
  }

  /** @internal */
  restoreAttributeBang(this: Base, attrName: string): void {
    StateGuard.authorize(this, attrName, () =>
      rbCallSuper(this, RecordMethods.prototype.restoreAttributeBang, attrName),
    );
  }

  /** @internal */
  clearAttributeChange(this: Base, attrName: string): void {
    rbCallSuper(this, RecordMethods.prototype.clearAttributeChange, attrName);
    StateGuard.forget(this, attrName);
  }
}

export class WriterGuard {
  declare readonly targets: Set<string>;
  declare readonly writers: Set<string>;

  constructor() {
    Object.defineProperty(this, reopenable, { value: true });
    markModuleObject(this);
    Object.defineProperty(this, "targets", { value: new Set<string>() });
    Object.defineProperty(this, "writers", { value: new Set<string>() });
  }

  guard(name: string): void {
    if (this.writers.has(name)) return;
    this.writers.add(name);

    const writer = function (this: Base, value: unknown): void {
      if (!isSuperDefined(this, writer, name)) {
        this.writeAttribute(name, value);
        return;
      }

      StateGuard.checkWriteBang(
        this,
        fetch((this.constructor as RecordClass).attributeAliases, name, name),
        value,
      );
      rbCallSuper(this, writer, value);
    };
    const reader = function (this: Base): unknown {
      return isSuperDefined(this, reader, name)
        ? rbCallSuper(this, reader)
        : this.readAttribute(name);
    };
    rbModDefineMethod(this, name, { get: reader, set: writer });
  }

  merge(other: WriterGuard): void {
    for (const target of other.targets) this.targets.add(target);
    for (const name of other.writers) this.guard(name);
  }
}

export const AliasGuard = {
  aliasAttribute(this: RecordClass, newName: string, oldName: string): void {
    rbCallSuper(this, AliasGuard.aliasAttribute, newName, oldName);
    const guard = StateGuard.writerGuard(this);
    const target = fetch(this.attributeAliases, oldName, oldName);
    if (!guard?.targets.has(target)) return;

    for (const model of [this, ...this.descendants]) {
      StateGuard.ownWriterGuard(model as RecordClass).guard(newName);
    }
  },

  /** @noRailsEquivalent PERMANENT */
  [inherited](this: RecordClass, subclass: RecordClass): void {
    const guard = StateGuard.writerGuard(this);
    if (guard) StateGuard.ownWriterGuard(subclass).merge(guard);
  },
};

export const StateGuard = {
  AUTHORIZED_WRITES: "@_state_machines_authorized_writes",
  AUTHORIZED_STATES: "@_state_machines_authorized_states",
  CONSTRUCTION_WRITES: "@_state_machines_construction_writes",

  RecordMethods,
  WriterGuard,
  AliasGuard,

  install(klass: RecordClass, attribute: string): void {
    if (!isModuleIncluded(klass, RecordMethods)) include(klass, RecordMethods);
    if (!isModuleIncluded(rbSingletonClass(klass), AliasGuard)) {
      const displaced = (klass as unknown as Partial<Inheritable>)[inherited];
      prepend(rbSingletonClass(klass), AliasGuard);
      Object.defineProperty(klass, inherited, {
        value(this: RecordClass, subclass: RecordClass) {
          displaced?.call(this, subclass);
          AliasGuard[inherited].call(this, subclass);
        },
        configurable: true,
      });
    }

    const name = attribute;
    const target = fetch(klass.attributeAliases, name, name);
    for (const model of [klass, ...klass.descendants] as RecordClass[]) {
      const guard = this.ownWriterGuard(model);
      guard.targets.add(target);
      const aliases = Object.entries(model.attributeAliases)
        .filter(([, aliased]) => aliased === target)
        .map(([alias]) => alias);
      for (const writer of [name, target, ...aliases]) guard.guard(writer);
    }
  },

  writerGuard(klass: RecordClass): WriterGuard | null {
    return rbModAncestors(klass).find((mod) => mod instanceof WriterGuard) ?? null;
  },

  ownWriterGuard(klass: RecordClass): WriterGuard {
    const ancestors = rbModAncestors(klass);
    const own = ancestors
      .slice(0, ancestors.indexOf(klass))
      .find((mod) => mod instanceof WriterGuard);
    if (own) return own;
    const mod = new WriterGuard();
    prepend(klass, mod);
    return mod;
  },

  checkWriteBang(record: Base, name: string, value: unknown): void {
    const machine = this.machineFor(record, name);
    if (!machine) return;
    const authorized = rbObjIvarGet(record, this.AUTHORIZED_WRITES) as Set<string> | null;
    if (authorized?.has(name)) return;

    const writes = rbObjIvarGet(record, this.CONSTRUCTION_WRITES) as Set<string> | null;
    if (writes) {
      writes.add(name);
      return;
    }

    const current = this.currentValue(record, machine);
    if (this.isSameState(record, machine, current, value)) return;

    throw new DirectStateAssignment(record, { machine, from: current, to: value });
  },

  authorize<T>(record: Base, name: string, block: () => T): T {
    const writes = (rbObjIvarGet(record, this.AUTHORIZED_WRITES) ??
      rbObjIvarSet(record, this.AUTHORIZED_WRITES, new Set<string>())) as Set<string>;
    const added = !writes.has(name);
    writes.add(name);
    try {
      const result = block();
      const machine = this.machineFor(record, name);
      if (machine) this.remember(record, name, this.currentValue(record, machine));
      return result;
    } finally {
      if (added) writes.delete(name);
    }
  },

  beginConstruction(record: Base): void {
    rbObjIvarSet(record, this.CONSTRUCTION_WRITES, new Set<string>());
  },

  finishConstruction(record: Base): void {
    const writes = rbObjIvarGet(record, this.CONSTRUCTION_WRITES) as Set<string> | null;
    rbObjIvarSet(record, this.CONSTRUCTION_WRITES, null);
    if (writes === null || writes.size === 0) return;

    const machines = groupBy(
      [...(record.constructor as RecordClass).stateMachines.values()],
      (machine) => this.guardedName(machine),
    );
    for (const name of writes) {
      const siblings = machines.get(name);
      if (siblings === undefined) continue;
      const machine = siblings.find((sibling) => sibling.initialState(record)) ?? siblings[0];
      const current = this.currentValue(record, machine);
      const expected = machine.initialState(record)?.value() ?? null;
      if (this.isSameState(record, machine, expected, current)) {
        this.remember(record, name, current);
        continue;
      }

      throw new DirectStateAssignment(record, { machine, from: expected, to: current });
    }
  },

  verifyPersistableBang(record: Base): void {
    this.eachPersistedState(record, (machine, name, current, legitimate) => {
      if (legitimate) return;

      const from = record.attributeInDatabase(name);
      throw new DirectStateAssignment(record, { machine, from, to: current });
    });
  },

  legitimateStates(record: Base): Map<string, unknown> {
    const states = new Map<string, unknown>();
    this.eachPersistedState(record, (_machine, name, current, legitimate) => {
      if (legitimate) states.set(name, current);
    });
    return states;
  },

  verifyBeforeTransitionsBang(record: Base): void {
    if (this.queuedWork(record)) this.verifyPersistableBang(record);
  },

  ensureNoQueuedWorkBang(
    record: Base,
    { operation = "becomes" }: { operation?: string } = {},
  ): void {
    const [machine, event] = this.queuedWork(record) ?? [];
    if (machine) throw new PendingStateEvent(record, machine, event!, { operation });
  },

  copyAuthorizations(source: Base, target: Base): void {
    const states = rbObjIvarGet(source, this.AUTHORIZED_STATES) as Map<string, unknown> | null;
    rbObjIvarSet(target, this.AUTHORIZED_STATES, states && new Map(states));
  },

  forget(record: Base, name: string | null = null): void {
    const authorized = rbObjIvarGet(record, this.AUTHORIZED_STATES) as Map<string, unknown> | null;
    if (!authorized) return;

    if (name !== null) authorized.delete(name);
    else authorized.clear();
  },

  guardedName(machine: Machine): string {
    const name = machine.attribute();
    return fetch((machine.ownerClass as RecordClass).attributeAliases, name, name);
  },

  /** @internal */
  eachPersistedState(
    record: Base,
    block: (machine: Machine, name: string, current: unknown, legitimate: boolean) => void,
  ): void {
    const authorized = rbObjIvarGet(record, this.AUTHORIZED_STATES) as Map<string, unknown> | null;
    const seen = new Set<string>();

    for (const machine of (record.constructor as RecordClass).stateMachines.values() as Iterable<
      Machine & {
        isDirectAssignmentDenied(): boolean;
        isTransientAttribute(klass: object): boolean;
      }
    >) {
      if (!machine.isDirectAssignmentDenied()) continue;

      const name = this.guardedName(machine);
      if (seen.has(name)) continue;
      seen.add(name);
      if (!record._hasAttribute(name) || machine.isTransientAttribute(record.constructor)) continue;

      const current = record._readAttribute(name);
      const legitimate =
        !record.attributeChanged(name) ||
        (authorized?.has(name) === true &&
          this.isSameState(record, machine, authorized.get(name), current));
      block(machine, name, current, legitimate);
    }
  },

  /** @internal */
  machineFor(record: Base, name: string): Machine | null {
    for (const machine of (record.constructor as RecordClass).stateMachines.values() as Iterable<
      Machine & { isDirectAssignmentDenied(): boolean }
    >) {
      if (machine.isDirectAssignmentDenied() && this.guardedName(machine) === name) return machine;
    }
    return null;
  },

  /** @internal */
  queuedWork(record: Base): [Machine, string] | null {
    for (const machine of (record.constructor as RecordClass).stateMachines.values()) {
      if (machine.action === null) continue;

      let event = machine.read(record, "event") as string | null;
      event ??=
        (machine.read(record, "event_transition", true) as { event: string } | null)?.event ?? null;
      if (event !== null) return [machine, event];
    }
    return null;
  },

  /** @internal */
  currentValue(record: Base, machine: Machine): unknown {
    const name = this.guardedName(machine);
    return (
      (record._hasAttribute(name)
        ? record._readAttribute(name)
        : (record as unknown as Record<string, unknown>)[machine.attribute()]) ?? null
    );
  },

  /** @internal */
  isSameState(record: Base, machine: Machine, left: unknown, right: unknown): boolean {
    return rbEqual(this.canonical(record, machine, left), this.canonical(record, machine, right));
  },

  /** @internal */
  canonical(record: Base, machine: Machine, value: unknown): unknown {
    const name = this.guardedName(machine);
    if (record._hasAttribute(name)) {
      return (record.constructor as RecordClass).typeForAttribute(name).cast(value) ?? null;
    } else {
      return value ?? null;
    }
  },

  /** @internal */
  remember(record: Base, name: string, value: unknown): void {
    const authorized = (rbObjIvarGet(record, this.AUTHORIZED_STATES) ??
      rbObjIvarSet(record, this.AUTHORIZED_STATES, new Map<string, unknown>())) as Map<
      string,
      unknown
    >;
    authorized.set(name, value);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => StateGuard, null, "StateMachines::Integrations::ActiveRecord::StateGuard"],
  [() => AliasGuard, null, "StateMachines::Integrations::ActiveRecord::StateGuard::AliasGuard"],
  [
    () => RecordMethods,
    null,
    "StateMachines::Integrations::ActiveRecord::StateGuard::RecordMethods",
  ],
  [() => WriterGuard, null, "StateMachines::Integrations::ActiveRecord::StateGuard::WriterGuard"],
]);
