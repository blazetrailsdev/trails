import { ActiveModel, AttributeSet } from "@blazetrails/activemodel";
import type { Base } from "@blazetrails/activerecord";
import type {
  NullTransaction,
  Transaction,
} from "@blazetrails/activerecord/connection-adapters/abstract/transaction.js";
import { rbAryReplace, rejectBang } from "@blazetrails/ruby-compat/array";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import {
  constDefined,
  isModuleIncluded,
  prepend,
  rbCallSuper,
} from "@blazetrails/ruby-compat/include";
import { rbObjIvarDefined, rbObjIvarGet, rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import { rbConstGet } from "@blazetrails/ruby-compat/variable";
import type { Transition } from "@blazetrails/state-machines/transition";
import { Save } from "./save.js";

export const IVAR = "@state_machines_audit_trail";

export class InitialTransition {
  /** @noRailsEquivalent PERMANENT */
  readonly namespace: string | null;
  /** @noRailsEquivalent PERMANENT */
  readonly to: unknown;

  constructor({ namespace, to }: { namespace: string | null; to: unknown }) {
    this.namespace = namespace;
    this.to = to;
    Object.freeze(this);
  }

  get from(): null {
    return null;
  }

  get event(): null {
    return null;
  }

  get machine(): null {
    return null;
  }

  get args(): null {
    return null;
  }
}

export class Entry {
  readonly transition: Transition;
  writtenIn: Transaction | NullTransaction | null = null;

  constructor(transition: Transition) {
    this.transition = transition;
  }

  isWritten(): boolean {
    return this.writtenIn !== null;
  }

  isRunningOn(record: object): boolean {
    return (
      this.transition.object === record &&
      !this.transition.isPersisted() &&
      this.transition.refusal === null
    );
  }

  isWrittenRowPending(transactionOpen: boolean): boolean {
    return this.isWritten() && !this.isWrittenRowLost() && !this.isWrittenRowFinal(transactionOpen);
  }

  isWrittenRowLost(): boolean {
    return this.isWritten() && this.writtenIn!.state!.isRolledback();
  }

  isWrittenRowFinal(transactionOpen: boolean): boolean {
    if (!this.isWritten()) return false;

    const { state } = this.writtenIn!;
    return state!.isFullyCommitted() || (state!.isCommitted() && !transactionOpen);
  }
}

export const CopyGuard = {
  initializeCopy(this: AttributeSet, source: AttributeSet): void {
    rbCallSuper(this, CopyGuard.initializeCopy, source);
    if (rbObjIvarDefined(this, IVAR)) rbObjIvarSet(this, IVAR, new Journal());
  },
};

export class Journal {
  static readonly IVAR = IVAR;
  static readonly InitialTransition = InitialTransition;
  static readonly Entry = Entry;
  static readonly CopyGuard = CopyGuard;

  private _entries: Entry[];

  constructor() {
    this._entries = [];
  }

  /** @missingRailsName instanceVariableGet — PERMANENT */
  static of(record: object): Journal {
    return this.forAttributes((record as Base)._attributes);
  }

  static attributeSet(attributes: AttributeSet): AttributeSet {
    while (this.isReindexed(attributes)) {
      attributes = rbObjIvarGet(attributes, "@shared") as AttributeSet;
    }
    return attributes;
  }

  static isReindexed(attributes: AttributeSet): boolean {
    return (
      constDefined(ActiveModel, "ReindexedAttributeSet", false) &&
      attributes instanceof
        (rbConstGet(ActiveModel, "ReindexedAttributeSet") as new (...args: never) => AttributeSet)
    );
  }

  static guardCopies(): void {
    if (isModuleIncluded(AttributeSet, CopyGuard)) return;

    prepend(AttributeSet, CopyGuard);
  }

  static forAttributes(attributes: AttributeSet): Journal {
    attributes = this.attributeSet(attributes);
    return (rbObjIvarGet(attributes, IVAR) ??
      (Object.isFrozen(attributes)
        ? new this()
        : rbObjIvarSet(attributes, IVAR, new this()))) as Journal;
  }

  static migrate(record: object, from: AttributeSet | null, to: AttributeSet): void {
    if (from == null) return;

    from = this.attributeSet(from);
    if (from === this.attributeSet(to)) return;

    const old = rbObjIvarGet(from, IVAR) as Journal | null;
    if (old === null) return;

    const [moving, staying] = partition(
      old.entries,
      (entry) =>
        entry.isWritten() || entry.transition.isPersisted() || entry.transition.object === record,
    );
    rbAryReplace(old.entries, staying);
    this.forAttributes(to).entries.push(...moving);
  }

  static async carryOver(record: Base, from: AttributeSet | null, to: AttributeSet): Promise<void> {
    if (from == null) return;

    from = this.attributeSet(from);
    if (from === this.attributeSet(to)) return;

    const old = rbObjIvarGet(from, IVAR) as Journal | null;
    if (old === null) return;

    const saving = Save.owed(record);
    const transactionOpen = await record.constructor.withConnection((connection) =>
      connection.isTransactionOpen(),
    );
    const [running, staying] = partition(
      old.entries,
      (entry) =>
        entry.isRunningOn(record) ||
        saving.includes(entry) ||
        entry.isWrittenRowPending(transactionOpen),
    );
    rbAryReplace(old.entries, staying);
    this.forAttributes(to).entries.push(...running);
  }

  get entries(): Entry[] {
    return this._entries;
  }

  async note(transition: Transition): Promise<void> {
    this.prune(
      await (transition.object as Base).constructor.withConnection((connection) =>
        connection.isTransactionOpen(),
      ),
    );
    if (this.entryFor(transition) === null) this.entries.push(new Entry(transition));
  }

  prune(transactionOpen: boolean): void {
    rejectBang(
      this.entries,
      (entry) =>
        entry.isWrittenRowFinal(transactionOpen) ||
        (entry.transition.refusal !== null && !entry.transition.isPersisted()),
    );
  }

  forget(transition: Transition): void {
    rejectBang(
      this.entries,
      (entry) => entry.transition === transition && !entry.transition.isPersisted(),
    );
  }

  firstPersisted(machineName: string): Transition | null {
    return (
      this.entries
        .map((entry) => entry.transition)
        .find(
          (transition) => transition.machine.name === machineName && transition.isPersisted(),
        ) ?? null
    );
  }

  marshalDump(): null {
    return null;
  }

  marshalLoad(_: unknown): void {
    this._entries = [];
  }

  /** @internal */
  private entryFor(transition: Transition): Entry | null {
    return this.entries.find((entry) => entry.transition === transition) ?? null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Journal, null, "StateMachines::AuditTrail::Journal"],
  [() => CopyGuard, null, "StateMachines::AuditTrail::Journal::CopyGuard"],
  [() => Entry, null, "StateMachines::AuditTrail::Journal::Entry"],
]);
