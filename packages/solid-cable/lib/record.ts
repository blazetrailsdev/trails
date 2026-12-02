import { constSet } from "@blazetrails/ruby-compat/include";
import { Base, type Relation } from "@blazetrails/activerecord";
import { sql } from "@blazetrails/arel";
import { SolidCable } from "./solid-cable.js";

export class Record extends Base {
  static {
    this.abstractClass = true;
  }

  static nonBlockingLock<T extends typeof Record>(this: T): Relation<InstanceType<T>> {
    if (SolidCable.useSkipLocked()) {
      return this.lock(sql("FOR UPDATE SKIP LOCKED"));
    } else {
      return this.lock();
    }
  }
}

constSet(SolidCable, "Record", Record);

declare module "@blazetrails/activerecord" {
  // eslint-disable-next-line unused-imports/no-unused-vars
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    nonBlockingLock<R extends Record>(this: Relation<R>): Relation<R>;
  }
}
