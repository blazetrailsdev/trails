import type { Base } from "@blazetrails/activerecord";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import {
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRemoveInstanceVariable,
} from "@blazetrails/ruby-compat/object";
import type { Entry, Journal } from "./journal.js";

const IVAR = "@state_machines_audit_trail_saves";

type Frames = ReadonlyMap<object, Save>;

export class Save {
  static readonly IVAR = IVAR;

  private _toWrite: Entry[];
  private _toDrop: Entry[];

  constructor() {
    this._toWrite = [];
    this._toDrop = [];
  }

  static stack(record: object): Save[] {
    return (rbObjIvarGet(record, IVAR) ?? rbObjIvarSet(record, IVAR, [])) as Save[];
  }

  static current(record: object): Save | null {
    return Fiber.get<Frames>(IVAR)?.get(record) ?? null;
  }

  /** @inventedArm fork — PERMANENT */
  static async around<R>(record: object, block: () => R | Promise<R>): Promise<R> {
    this.stack(record).push(new this());
    const save = this.stack(record).at(-1)!;
    try {
      return await Fiber.fork(IVAR, () => {
        Fiber.set(IVAR, new Map(Fiber.get<Frames>(IVAR) ?? []).set(record, save));
        return block();
      });
    } finally {
      const saves = this.stack(record);
      saves.splice(saves.indexOf(save), 1);
      if (saves.length === 0) rbObjRemoveInstanceVariable(record, IVAR);
    }
  }

  static owed(record: object): Entry[] {
    return ((rbObjIvarGet(record, IVAR) ?? []) as Save[]).flatMap((save) => save.owed());
  }

  get toWrite(): Entry[] {
    return this._toWrite;
  }

  get toDrop(): Entry[] {
    return this._toDrop;
  }

  rowWritten(record: Base, journal: Journal): void {
    this._toWrite = [];
    this._toDrop = [];
    for (const entry of journal.entries) {
      const { transition } = entry;
      if (!transition.isPersisted()) continue;

      if (!entry.isWritten()) {
        this._toWrite.push(entry);
      } else if (entry.isWrittenRowLost()) {
        (record.isSavedChangeToAttribute(transition.machine.attribute())
          ? this._toWrite
          : this._toDrop
        ).push(entry);
      }
    }
  }

  owed(): Entry[] {
    return this.toWrite.filter(
      (entry) => entry.transition.isPersisted() && (!entry.isWritten() || entry.isWrittenRowLost()),
    );
  }

  take(journal: Journal): [writing: Entry[], dropping: Entry[]] {
    const tracked = (entry: Entry): boolean => journal.entries.some((noted) => noted === entry);
    const writing = this.owed().filter(tracked);
    const dropping = this.toDrop.filter((entry) => entry.isWrittenRowLost());
    this._toWrite = [];
    this._toDrop = [];
    return [writing, dropping];
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Save, null, "StateMachines::AuditTrail::Save"]]);
