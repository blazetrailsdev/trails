import { hashAset } from "@blazetrails/ruby-compat/hash";
import { upcaseFirst } from "@blazetrails/activesupport";
import {
  classModule,
  include,
  included,
  rbClassInheritedP,
} from "@blazetrails/ruby-compat/include";
import { rbFSend, rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { Devise } from "./namespaces.js";

type Model = Record<string, unknown>;
type Predicate = () => unknown;

export const DirtyTrackingActiveRecordMethods = {
  get deviseEmailBeforeLastSave(): unknown {
    return (this as Model).emailBeforeLastSave;
  },

  get deviseEmailInDatabase(): unknown {
    return (this as Model).emailInDatabase;
  },

  isDeviseSavedChangeToEmail(this: Model): unknown {
    return (this.isSavedChangeToEmail as Predicate)();
  },

  isDeviseSavedChangeToEncryptedPassword(this: Model): unknown {
    return (this.isSavedChangeToEncrypted_password as Predicate)();
  },

  isDeviseWillSaveChangeToEmail(this: Model): unknown {
    return (this.isWillSaveChangeToEmail as Predicate)();
  },

  deviseUnconfirmedEmailWillChangeBang(this: Model): unknown {
    return (this.unconfirmed_emailWillChange as Predicate)();
  },

  isDeviseRespondToAndWillSaveChangeToAttribute(this: Model, attribute: string): unknown {
    return (
      rbObjRespondTo(this, `isWillSaveChangeTo${upcaseFirst(attribute)}`) &&
      rbFSend(this, `isWillSaveChangeTo${upcaseFirst(attribute)}`)
    );
  },
};

export const DirtyTrackingMongoidMethods = {
  get deviseEmailBeforeLastSave(): unknown {
    return rbObjRespondTo(this, "emailPreviouslyWas")
      ? (this as Model).emailPreviouslyWas
      : (this as Model).emailWas;
  },

  get deviseEmailInDatabase(): unknown {
    return (this as Model).emailWas;
  },

  isDeviseSavedChangeToEmail(this: Model): unknown {
    return rbObjRespondTo(this, "emailPreviouslyChanged")
      ? (this.emailPreviouslyChanged as Predicate)()
      : (this.emailChanged as Predicate)();
  },

  isDeviseSavedChangeToEncryptedPassword(this: Model): unknown {
    return rbObjRespondTo(this, "encrypted_passwordPreviouslyChanged")
      ? (this.encrypted_passwordPreviouslyChanged as Predicate)()
      : (this.encrypted_passwordChanged as Predicate)();
  },

  isDeviseWillSaveChangeToEmail(this: Model): unknown {
    return (this.emailChanged as Predicate)();
  },

  deviseUnconfirmedEmailWillChangeBang(this: Model): unknown {
    (this.unconfirmed_emailWillChange as Predicate)();
    return hashAset(this.changedAttributes as object, "unconfirmed_email", null);
  },

  isDeviseRespondToAndWillSaveChangeToAttribute(this: Model, attribute: string): unknown {
    return rbObjRespondTo(this, `${attribute}Changed`) && rbFSend(this, `${attribute}Changed`);
  },
};

export class Orm {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static DirtyTrackingActiveRecordMethods = DirtyTrackingActiveRecordMethods;
  static DirtyTrackingMongoidMethods = DirtyTrackingMongoidMethods;

  static isActiveRecord(model: unknown): boolean | null {
    return (
      TopLevel.ActiveRecord != null &&
      model !== TopLevel.ActiveRecord.Base &&
      rbClassInheritedP(model, TopLevel.ActiveRecord.Base)
    );
  }

  static [included](model: object): void {
    if (Devise.Orm!.isActiveRecord(model)) {
      include(model, DirtyTrackingActiveRecordMethods);
    } else {
      include(model, DirtyTrackingMongoidMethods);
    }
  }
}

Devise.Orm = Orm;
