import type { Base } from "@blazetrails/activerecord";
import {
  Concern,
  extend,
  isPresent,
  seconds,
  zone,
  type Duration,
  type TimeZone,
} from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import type { Time } from "@blazetrails/date";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbCFloat, rbCInteger, rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbInspect, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import "../devise-security.js";
import "../hooks/password-expirable.js";

type Expiry = Duration | number | boolean | null;

type PasswordExpirableRecord = Base &
  PasswordExpirable & {
    password_changed_at: Time | null;
    encrypted_passwordChanged(): unknown;
    password_changed_atChanged(): unknown;
    isWillSaveChangeToEncrypted_password(): unknown;
    isWillSaveChangeToPassword_changed_at(): unknown;
  };

type PasswordExpirableClass = typeof Base & {
  expirePasswordAfter: Expiry;
  withoutPasswordChangeRequested(): ReturnType<typeof Base.where>;
};

type PasswordExpirableRelation = PasswordExpirableClass & { model: PasswordExpirableClass };

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    PasswordExpirable?: typeof PasswordExpirable;
  }
}

export const ClassMethods = {};
Devise.Models!.config(ClassMethods, "expirePasswordAfter");

export class PasswordExpirable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;
  declare static withPasswordChangeRequested: () => ReturnType<typeof Base.where>;
  declare static withoutPasswordChangeRequested: () => ReturnType<typeof Base.where>;
  declare static withExpiredPassword: () => ReturnType<typeof Base.where>;
  declare static withoutExpiredPassword: () => ReturnType<typeof Base.where>;

  isNeedChangePassword(this: PasswordExpirableRecord): boolean {
    return this.isPasswordChangeRequested() || this.isPasswordTooOld();
  }

  async needChangePasswordBang(this: PasswordExpirableRecord): Promise<unknown> {
    if (!this.isPasswordExpirationEnabled()) return null;

    this.needChangePassword();
    return await this.save({ validate: false });
  }

  declare expirePasswordBang: PasswordExpirable["needChangePasswordBang"];
  declare requestPasswordChangeBang: PasswordExpirable["needChangePasswordBang"];

  needChangePassword(this: PasswordExpirableRecord): void {
    if (!this.isPasswordExpirationEnabled()) return;

    this.password_changed_at = null;
  }

  declare expirePassword: PasswordExpirable["needChangePassword"];
  declare requestPasswordChange: PasswordExpirable["needChangePassword"];

  get expirePasswordAfter(): Expiry {
    return (this.constructor as unknown as PasswordExpirableClass).expirePasswordAfter;
  }

  isPasswordChangeRequested(this: PasswordExpirableRecord): boolean {
    if (!this.isPasswordExpirationEnabled()) return false;
    if (this.isNewRecord()) return false;

    return this.password_changed_at == null;
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  isPasswordTooOld(this: PasswordExpirableRecord): boolean {
    if (this.isNewRecord()) return false;
    if (!this.isPasswordExpirationEnabled()) return false;
    if (this.isExpirePasswordOnDemand()) return false;

    if (this.password_changed_at == null) throw new NoMethodError("undefined method '<' for nil");
    return cmp(this.password_changed_at, seconds(Number(this.expirePasswordAfter)).ago())! < 0;
  }

  declare isPasswordExpired: PasswordExpirable["isPasswordTooOld"];

  /** @internal */
  updatePasswordChanged(this: PasswordExpirableRecord): void {
    if (rbObjRespondTo(this, "isWillSaveChangeToAttribute")) {
      if (!(
        (this.isNewRecord() || rtest(this.isWillSaveChangeToEncrypted_password())) &&
        !rtest(this.isWillSaveChangeToPassword_changed_at())
      )) {
        return;
      }
    } else {
      if (!(
        (this.isNewRecord() || rtest(this.encrypted_passwordChanged())) &&
        !rtest(this.password_changed_atChanged())
      )) {
        return;
      }
    }

    this.password_changed_at = (zone() as TimeZone).now() as unknown as Time;
  }

  /** @internal */
  isPasswordExpirationEnabled(): boolean {
    return (
      this.expirePasswordAfter instanceof rbCInteger ||
      this.expirePasswordAfter instanceof rbCFloat ||
      this.isExpirePasswordOnDemand()
    );
  }

  /** @internal */
  isExpirePasswordOnDemand(): boolean {
    return isPresent(this.expirePasswordAfter) && this.expirePasswordAfter === true;
  }
}

extend(PasswordExpirable, Concern);
Object.defineProperty(PasswordExpirable, "ClassMethods", { value: ClassMethods });

PasswordExpirable.prototype.expirePasswordBang = PasswordExpirable.prototype.needChangePasswordBang;
PasswordExpirable.prototype.requestPasswordChangeBang =
  PasswordExpirable.prototype.needChangePasswordBang;
PasswordExpirable.prototype.expirePassword = PasswordExpirable.prototype.needChangePassword;
PasswordExpirable.prototype.requestPasswordChange = PasswordExpirable.prototype.needChangePassword;
PasswordExpirable.prototype.isPasswordExpired = PasswordExpirable.prototype.isPasswordTooOld;

Concern.included.call(PasswordExpirable, null, function (this: PasswordExpirableClass) {
  this.scope("withPasswordChangeRequested", function (this: PasswordExpirableClass) {
    return this.where({ password_changed_at: null });
  });
  this.scope("withoutPasswordChangeRequested", function (this: PasswordExpirableClass) {
    return this.where().not({ password_changed_at: null });
  });
  this.scope("withExpiredPassword", function (this: PasswordExpirableRelation) {
    if (!((this.model.expirePasswordAfter as unknown) instanceof rbCNumeric)) {
      throw new NoMethodError(
        `undefined method 'seconds' for ${rbInspect(this.model.expirePasswordAfter)}`,
      );
    }
    return this.where(
      "password_changed_at is NULL OR password_changed_at < ?",
      seconds(Number(this.model.expirePasswordAfter)).ago(),
    );
  });
  this.scope("withoutExpiredPassword", function (this: PasswordExpirableRelation) {
    if (!((this.model.expirePasswordAfter as unknown) instanceof rbCNumeric)) {
      throw new NoMethodError(
        `undefined method 'seconds' for ${rbInspect(this.model.expirePasswordAfter)}`,
      );
    }
    return this.withoutPasswordChangeRequested().where(
      "password_changed_at >= ?",
      seconds(Number(this.model.expirePasswordAfter)).ago(),
    );
  });
  this.beforeSave(":updatePasswordChanged");
});

Devise.Models!.PasswordExpirable = PasswordExpirable;
