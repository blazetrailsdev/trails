import { Base, type Relation, type ScopeMethod } from "@blazetrails/activerecord";
import type { Time } from "@blazetrails/date";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import type { Included } from "@blazetrails/activesupport";
import type { ClassMethods, Model } from "../../lib/discard.js";

export interface BulkDiscard {
  discardAll(): Promise<unknown>;
  undiscardAll(): Promise<unknown>;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface DiscardRecord extends Included<Model> {}

export abstract class DiscardRecord extends Base {
  declare discarded_at: Time | null;
  declare discarded_atChanged: () => boolean;

  declare static discardColumn: string;
  declare static kept: ScopeMethod<DiscardRecord>;
  declare static undiscarded: ScopeMethod<DiscardRecord>;
  declare static discarded: ScopeMethod<DiscardRecord>;
  declare static withDiscarded: () => Relation<DiscardRecord> & {
    discarded: ScopeMethod<DiscardRecord>;
  };
  declare static beforeDiscard: typeof Base.beforeSave;
  declare static afterDiscard: typeof Base.afterSave;
  declare static beforeUndiscard: typeof Base.beforeSave;
  declare static afterUndiscard: typeof Base.afterSave;
  declare static discardAll: typeof ClassMethods.discardAll;
  declare static discardAllBang: typeof ClassMethods.discardAllBang;
  declare static undiscardAll: typeof ClassMethods.undiscardAll;
  declare static undiscardAllBang: typeof ClassMethods.undiscardAllBang;

  static {
    this.abstractClass = true;
  }
}

export function abortCallback(): never {
  kernelThrow(":abort");
}
