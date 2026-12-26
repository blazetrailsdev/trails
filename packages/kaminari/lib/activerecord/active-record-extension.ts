import { ActiveRecord, type Base } from "@blazetrails/activerecord";
import { Concern, extend, include } from "@blazetrails/activesupport";
import { inherited, isModuleIncluded, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbClassSuperclass, rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { ActiveRecordModelExtension } from "./active-record-model-extension.js";

type Model = typeof Base;

export const ClassMethods = {
  /** @noRailsEquivalent CONVERGEABLE extend-chains-the-inherited-hooks-of-several-modules */
  [inherited](this: Model, kls: Model): void {
    if (rbClassSuperclass(kls) === ActiveRecord.Base) include(kls, ActiveRecordModelExtension);
  },

  /** @noRailsEquivalent PERMANENT */
  respondToMissing(this: Model, name: string, includePrivate: boolean): boolean {
    if (this !== ActiveRecord.Base) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      let kls: Model = this;
      while (rbClassSuperclass(kls) !== ActiveRecord.Base) kls = rbClassSuperclass(kls) as Model;
      if (!isModuleIncluded(kls, ActiveRecordModelExtension)) {
        ClassMethods[inherited].call(ActiveRecord.Base, kls);
        if (rbObjRespondTo(this, name)) return true;
      }
    }
    return rbCallSuper(this, ClassMethods.respondToMissing, name, includePrivate) as boolean;
  },

  /** @noRailsEquivalent PERMANENT */
  methodMissing(this: Model, name: string, ...args: unknown[]): unknown {
    if (name in this) return rbFSend(this, name, ...args);
    return rbCallSuper(this, ClassMethods.methodMissing, name, ...args);
  },
};

export const ActiveRecordExtension = { ClassMethods };

extend(ActiveRecordExtension, Concern);
(
  ActiveRecordExtension as unknown as {
    included(base: null, block: (this: Model) => void): void;
  }
).included(null, function (this: Model) {
  for (const kls of this.descendants) {
    if (rbClassSuperclass(kls) === ActiveRecord.Base) include(kls, ActiveRecordModelExtension);
  }
});
