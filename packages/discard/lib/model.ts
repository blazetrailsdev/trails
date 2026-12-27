import type { Base, ScopeMethod } from "@blazetrails/activerecord";
import { classAttribute, Concern, extend, isPresent } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { classModule } from "@blazetrails/ruby-compat/include";
import { RecordNotDiscarded, RecordNotUndiscarded } from "./errors.js";

type DiscardAll<T extends Base> = [T] extends [Base & DiscardMethods] ? () => Promise<T[]> : never;
type DiscardRecord = Base & DiscardMethods & { constructor: DiscardClass };
type DiscardClass = typeof Base & Omit<typeof Model, "prototype" | "ClassMethods">;
type DiscardScopes<T extends Base & DiscardMethods> = {
  kept: ScopeMethod<T>;
  discarded: ScopeMethod<T>;
};

/** @noRailsEquivalent PERMANENT */
export interface DiscardMethods {
  isDiscarded(): boolean;
  isUndiscarded(): boolean;
  isKept(): boolean;
  discard(): Promise<boolean>;
  discardBang(): Promise<boolean>;
  undiscard(): Promise<boolean>;
  undiscardBang(): Promise<boolean>;
  /** @internal */
  _raiseRecordNotDiscarded(): never;
  /** @internal */
  _raiseRecordNotUndiscarded(): never;
  /** @internal */
  discardedFailMessage(): string;
  /** @internal */
  undiscardedFailMessage(): string;
}

export const ClassMethods = {
  discardAll<T extends Base & DiscardMethods>(this: DiscardScopes<T>): Promise<T[]> {
    return this.kept().each((record) => record.discard());
  },

  discardAllBang<T extends Base & DiscardMethods>(this: DiscardScopes<T>): Promise<T[]> {
    return this.kept().each((record) => record.discardBang());
  },

  undiscardAll<T extends Base & DiscardMethods>(this: DiscardScopes<T>): Promise<T[]> {
    return this.discarded().each((record) => record.undiscard());
  },

  undiscardAllBang<T extends Base & DiscardMethods>(this: DiscardScopes<T>): Promise<T[]> {
    return this.discarded().each((record) => record.undiscardBang());
  },
};

export class Model {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;
  declare static discardColumn: string;
  declare static kept: ScopeMethod<Base>;
  declare static undiscarded: ScopeMethod<Base>;
  declare static discarded: ScopeMethod<Base>;
  declare static withDiscarded: ScopeMethod<Base>;
  declare static beforeDiscard: typeof Base.beforeSave;
  declare static aroundDiscard: typeof Base.aroundSave;
  declare static afterDiscard: typeof Base.afterSave;
  declare static beforeUndiscard: typeof Base.beforeSave;
  declare static aroundUndiscard: typeof Base.aroundSave;
  declare static afterUndiscard: typeof Base.afterSave;

  isDiscarded(this: DiscardRecord): boolean {
    return isPresent(this.get(this.constructor.discardColumn));
  }

  isUndiscarded(this: DiscardRecord): boolean {
    return !this.isDiscarded();
  }

  declare isKept: Model["isUndiscarded"];

  async discard(this: DiscardRecord): Promise<boolean> {
    if (this.isDiscarded()) return false;

    return this.withTransactionReturningStatus(
      async () =>
        this.runCallbacks("discard", () =>
          this.updateAttribute(this.constructor.discardColumn, Time.current()),
        ) as Promise<boolean>,
    );
  }

  async discardBang(this: DiscardRecord): Promise<boolean> {
    return (await this.discard()) || this._raiseRecordNotDiscarded();
  }

  async undiscard(this: DiscardRecord): Promise<boolean> {
    if (!this.isDiscarded()) return false;

    return this.withTransactionReturningStatus(
      async () =>
        this.runCallbacks("undiscard", () =>
          this.updateAttribute(this.constructor.discardColumn, null),
        ) as Promise<boolean>,
    );
  }

  async undiscardBang(this: DiscardRecord): Promise<boolean> {
    return (await this.undiscard()) || this._raiseRecordNotUndiscarded();
  }

  /** @internal */
  _raiseRecordNotDiscarded(this: DiscardRecord): never {
    throw new RecordNotDiscarded(this.discardedFailMessage(), this);
  }

  /** @internal */
  _raiseRecordNotUndiscarded(this: DiscardRecord): never {
    throw new RecordNotUndiscarded(this.undiscardedFailMessage(), this);
  }

  /** @internal */
  discardedFailMessage(this: DiscardRecord): string {
    if (this.isDiscarded()) return "A discarded record cannot be discarded";

    return "Failed to discard the record";
  }

  /** @internal */
  undiscardedFailMessage(this: DiscardRecord): string {
    if (this.isUndiscarded()) return "An undiscarded record cannot be undiscarded";

    return "Failed to undiscard the record";
  }
}

Model.prototype.isKept = Model.prototype.isUndiscarded;

extend(Model, Concern);
Object.defineProperty(Model, "ClassMethods", { value: ClassMethods });

Concern.included.call(Model, null, function (this: DiscardClass) {
  classAttribute.call(this, "discardColumn");
  this.discardColumn = "discarded_at";

  this.scope("kept", function () {
    return (this as unknown as DiscardClass).undiscarded();
  });
  this.scope("undiscarded", function () {
    return this.where({ [(this.model as DiscardClass).discardColumn]: null });
  });
  this.scope("discarded", function () {
    return this.where().not({ [(this.model as DiscardClass).discardColumn]: null });
  });
  this.scope("withDiscarded", function () {
    return this.unscope({ ":where": (this.model as DiscardClass).discardColumn });
  });

  this.defineModelCallbacks("discard");
  this.defineModelCallbacks("undiscard");
});

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    discardAll: DiscardAll<T>;
    discardAllBang: DiscardAll<T>;
    undiscardAll: DiscardAll<T>;
    undiscardAllBang: DiscardAll<T>;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Model, null, "Discard::Model"],
  [() => ClassMethods, null, "Discard::Model::ClassMethods"],
]);
