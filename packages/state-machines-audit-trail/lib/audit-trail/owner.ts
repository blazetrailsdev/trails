import type { Base } from "@blazetrails/activerecord";
import { rejectBang } from "@blazetrails/ruby-compat/array";
import { prepend, rbCallSuper, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbObjIvarGet, rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import type { MachineClass } from "@blazetrails/state-machines/namespaces";
import { Journal } from "./journal.js";
import { Save } from "./save.js";

const HOOKED = "@state_machines_audit_trail_hooked";

export const Record = {
  async reload(this: Base, ...args: unknown[]): Promise<unknown> {
    const from = this._attributes;
    const result = await rbCallSuper(this, Record.reload, ...args);
    await Journal.carryOver(this, from, this._attributes);
    return result;
  },

  freeze(this: Base): unknown {
    const from = this._attributes;
    const result = rbCallSuper(this, Record.freeze);
    Journal.migrate(this, from, this._attributes);
    return result;
  },

  /** @internal */
  forgetAttributeAssignments(this: Base): void {
    const from = this._attributes;
    rbCallSuper(this, Record.forgetAttributeAssignments);
    Journal.migrate(this, from, this._attributes);
    Save.current(this)?.rowWritten(this, Journal.of(this));
  },

  /** @internal */
  createOrUpdate(this: Base, ...args: unknown[]): Promise<unknown> {
    return Save.around(this, () => rbCallSuper(this, Record.createOrUpdate, ...args));
  },

  /** @internal */
  restoreTransactionRecordState(this: Base, ...args: unknown[]): void {
    const from = this._attributes;
    rbCallSuper(this, Record.restoreTransactionRecordState, ...args);
    Journal.migrate(this, from, this._attributes);
  },
};

export const Owner = {
  HOOKED,
  Record,

  /** @missingRailsCall dup — PERMANENT */
  install(ownerClass: typeof Base): void {
    if (rbObjIvarGet(ownerClass, HOOKED)) return;

    rbObjIvarSet(ownerClass, HOOKED, true);
    Journal.guardCopies();
    prepend(ownerClass, Record);
    ownerClass.afterCreate(async (record: Base) => {
      if (Owner.isActing(record, ownerClass)) await Owner.created(record);
    });
    ownerClass.afterSave(async (record: Base) => {
      if (Owner.isActing(record, ownerClass)) await Owner.saved(record);
    });
    ownerClass.afterCommit(async (record: Base) => {
      if (Owner.isActing(record, ownerClass)) await Owner.committed(record);
    });
  },

  isActing(record: Base, installer: typeof Base): boolean {
    return (
      rbModAncestors(record.constructor)
        .reverse()
        .find((ancestor) => rbObjIvarGet(ancestor, HOOKED)) === installer
    );
  },

  async committed(record: Base): Promise<void> {
    const journal = Journal.of(record);
    await record.constructor.withConnection(async (connection) => {
      if (connection.isTransactionOpen()) {
        await connection.currentTransaction().afterCommit(() => Owner.committed(record));
      } else {
        journal.prune(false);
      }
    });
  },

  async created(record: Base): Promise<void> {
    for (const machine of (record.constructor as unknown as MachineClass).stateMachines.values()) {
      if (machine.isAuditTrail()) await machine.auditInitial(record);
    }
  },

  /** @inventedArm throw — PERMANENT */
  async saved(record: Base): Promise<void> {
    const journal = Journal.of(record);
    journal.prune(true);
    const save = Save.current(record);
    if (save === null) return;

    const transaction = await record.constructor.withConnection((connection) =>
      connection.currentTransaction(),
    );
    const [writing, dropping] = save.take(journal);
    const previous = writing.map((entry) => entry.writtenIn);
    for (const entry of writing) entry.writtenIn = transaction;
    let written = 0;
    try {
      for (const entry of writing) {
        await entry.transition.machine.auditWrite(record, entry.transition);
        written += 1;
      }
    } catch (error) {
      for (let i = written; i < writing.length; i += 1) writing[i].writtenIn = previous[i];
      throw error;
    }
    rejectBang(journal.entries, (entry) => dropping.includes(entry));
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Owner, null, "StateMachines::AuditTrail::Owner"],
  [() => Record, null, "StateMachines::AuditTrail::Owner::Record"],
]);
