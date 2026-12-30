import type { Base } from "@blazetrails/activerecord";
import { Concern, extend, isPresent } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { DatabaseAuthenticatable } from "@blazetrails/devise/models/database-authenticatable";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rtest } from "@blazetrails/ruby-compat/object";
import "../devise-security.js";
import { DeviseSecurity } from "../namespaces.js";
import { Compatibility } from "./compatibility.js";
import type { OldPassword } from "./active-record/old-password.js";

DeviseSecurity.loadPath["devise-security/models/active_record/old_password"] = () =>
  import("./active-record/old-password.js");

type PasswordArchivableRecord = Base &
  PasswordArchivable & {
    password: string | null;
    encrypted_password: string | null;
    encrypted_passwordWas: string | null;
    oldPasswords: ReturnType<typeof OldPassword.all> & {
      createBang(attributes: Record<string, unknown>): Promise<OldPassword>;
    };
    isValidPassword(password: string | null): boolean | null | Promise<boolean | null>;
    isWillSaveChangeToEncrypted_password(): unknown;
  };

interface PasswordArchivableClass {
  passwordArchivingCount: number;
  denyOldPasswords: boolean | number | string | null;
}

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    PasswordArchivable?: typeof PasswordArchivable;
  }
}

export const ClassMethods = {};
Devise.Models!.config(ClassMethods, "passwordArchivingCount", "denyOldPasswords");

export class PasswordArchivable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  isPasswordPresent(this: PasswordArchivableRecord): boolean {
    return isPresent(this.password);
  }

  async validatePasswordArchive(this: PasswordArchivableRecord): Promise<void> {
    if (
      rtest(this.isWillSaveChangeToEncrypted_password()) &&
      (await this.isPasswordArchiveIncluded())
    ) {
      this.errors.add("password", ":taken_in_past");
    }
  }

  maxOldPasswords(): number {
    switch (this.denyOldPasswords) {
      case true:
        return Math.max(1, this.archiveCount());
      case false:
        return 0;
      default:
        return toI(this.denyOldPasswords) as number;
    }
  }

  async isPasswordArchiveIncluded(this: PasswordArchivableRecord): Promise<boolean> {
    if (!(this.maxOldPasswords() > 0)) return false;

    const oldPasswordsIncludingCurChange = (await this.oldPasswords
      .reorder({ created_at: "desc" })
      .limit(this.maxOldPasswords())
      .pluck("encrypted_password")) as (string | null)[];
    oldPasswordsIncludingCurChange.push(this.encrypted_passwordWas);
    for (const oldPassword of oldPasswordsIncludingCurChange) {
      const object = new (this.constructor as unknown as new () => PasswordArchivableRecord)();
      object.encrypted_password = oldPassword;
      if (await object.isValidPassword(this.password)) return true;
    }
    return false;
  }

  get denyOldPasswords(): boolean | number | string | null {
    return (this.constructor as unknown as PasswordArchivableClass).denyOldPasswords;
  }

  set denyOldPasswords(count: boolean | number | string | null) {
    (this.constructor as unknown as PasswordArchivableClass).denyOldPasswords = count;
  }

  archiveCount(): number {
    return (this.constructor as unknown as PasswordArchivableClass).passwordArchivingCount;
  }

  /** @internal */
  async archivePassword(this: PasswordArchivableRecord): Promise<true | OldPassword[]> {
    if (this.maxOldPasswords() > 0) {
      if (
        await this.oldPasswords.where({ encrypted_password: this.encrypted_passwordWas }).isExists()
      ) {
        return true;
      }

      if (isPresent(this.encrypted_passwordWas)) {
        await this.oldPasswords.createBang({ encrypted_password: this.encrypted_passwordWas });
      }
      return await this.oldPasswords
        .reorder({ created_at: "desc" })
        .offset(this.maxOldPasswords())
        .destroyAll();
    } else {
      return await this.oldPasswords.destroyAll();
    }
  }
}

extend(PasswordArchivable, Concern);
include(PasswordArchivable, Compatibility);
include(PasswordArchivable, DatabaseAuthenticatable);
Object.defineProperty(PasswordArchivable, "ClassMethods", { value: ClassMethods });
Concern.included.call(PasswordArchivable, null, function (this: typeof Base) {
  this.hasMany("oldPasswords", {
    className: "OldPassword",
    as: "passwordArchivable",
    dependent: "destroy",
  });
  this.beforeUpdate(":archivePassword", { if: ":isWillSaveChangeToEncrypted_password" });
  this.validate(":validatePasswordArchive", { if: ":isPasswordPresent" });
});

Devise.Models!.PasswordArchivable = PasswordArchivable;

declare module "@blazetrails/devise/devise" {
  namespace Devise {
    namespace Models {
      interface PasswordArchivable extends Compatibility, DatabaseAuthenticatable {
        get oldPasswords(): PasswordArchivableRecord["oldPasswords"];
        isPasswordPresent(): boolean;
        validatePasswordArchive(): Promise<void>;
        maxOldPasswords(): number;
        isPasswordArchiveIncluded(): Promise<boolean>;
        get denyOldPasswords(): boolean | number | string | null;
        set denyOldPasswords(count: boolean | number | string | null);
        archiveCount(): number;
        archivePassword(): Promise<true | OldPassword[]>;
      }

      namespace PasswordArchivable {
        type ClassMethods = PasswordArchivableClass;
      }
    }
  }
}
