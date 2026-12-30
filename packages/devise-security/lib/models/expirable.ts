import type { Base, Relation as ActiveRecordRelation } from "@blazetrails/activerecord";
import { Concern, TopLevel, extend, seconds, type Duration } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { Devise } from "@blazetrails/devise";
import type { ModelClass } from "@blazetrails/devise/models";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { classModule, constDefined, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import "../devise-security.js";
import "../hooks/expirable.js";

type ExpirableRecord = Base &
  Omit<Expirable, "isActiveForAuthentication" | "inactiveMessage"> & {
    last_activity_at: Time | null;
    expired_at: Time | null;
  };

type ExpirableClass = typeof Base & {
  expireAfter: Duration;
  deleteExpiredAfter: Duration | number;
  expiredFor(time?: Duration | number): Relation;
  deleteAllExpiredFor(time: Duration | number): Promise<number>;
};

type Relation = ReturnType<typeof Base.where>;

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    Expirable?: typeof Expirable;
  }
}

export const ClassMethods = {
  async markExpired(this: ExpirableClass): Promise<void> {
    for (const u of (await this.all()) as unknown as ExpirableRecord[]) {
      if (u.isExpired() && u.expired_at == null) await u.expireBang();
    }
  },

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  expiredFor(this: ExpirableClass, time: Duration | number = this.deleteExpiredAfter): Relation {
    if (!((time as unknown) instanceof rbCNumeric)) {
      throw new NoMethodError(`undefined method 'seconds' for ${rbInspect(time)}`);
    }
    return this.where("expired_at < ?", seconds(Number(time)).ago());
  },

  async deleteAllExpiredFor(this: ExpirableClass, time: Duration | number): Promise<number> {
    return await this.expiredFor(time).deleteAll();
  },

  async deleteAllExpired(this: ExpirableClass): Promise<number> {
    return await this.deleteAllExpiredFor(this.deleteExpiredAfter);
  },
};
Devise.Models!.config(ClassMethods, "expireAfter", "deleteExpiredAfter");

export class Expirable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  async updateLastActivityBang(this: ExpirableRecord): Promise<boolean | undefined> {
    if (rbObjRespondTo(this, "updateColumn")) {
      return await this.updateColumn("last_activity_at", Time.now().utc());
    } else if (constDefined(TopLevel, "Mongoid")) {
      return await this.updateAttribute("last_activity_at", Time.now().utc());
    }
  }

  isExpired(this: ExpirableRecord): boolean {
    if (this.expired_at != null) return cmp(this.expired_at, Time.now().utc())! < 0;

    if (this.last_activity_at != null) {
      return (
        cmp(
          this.last_activity_at,
          (this.constructor as unknown as ExpirableClass).expireAfter.ago(),
        )! < 0
      );
    }

    return false;
  }

  async expireBang(
    this: ExpirableRecord,
    at: Time = Time.now().utc(),
  ): Promise<boolean | undefined> {
    this.expired_at = at;
    return await this.save({ validate: false });
  }

  async isActiveForAuthentication(this: ExpirableRecord): Promise<boolean> {
    const active = await rbCallSuper(this, Expirable.prototype.isActiveForAuthentication);
    return active != null && active !== false && !this.isExpired();
  }

  async inactiveMessage(this: ExpirableRecord): Promise<string> {
    return !this.isExpired()
      ? ((await rbCallSuper(this, Expirable.prototype.inactiveMessage)) as string)
      : ":expired";
  }
}

extend(Expirable, Concern);
Object.defineProperty(Expirable, "ClassMethods", { value: ClassMethods });

Devise.Models!.Expirable = Expirable;

declare module "@blazetrails/devise/devise" {
  namespace Devise {
    namespace Models {
      interface Expirable {
        updateLastActivityBang(): Promise<boolean | undefined>;
        isExpired(): boolean;
        expireBang(at?: Time): Promise<boolean | undefined>;
        isActiveForAuthentication(): boolean | null | Promise<boolean | null>;
        inactiveMessage(): string | Promise<string>;
      }

      namespace Expirable {
        interface ClassMethods extends Pick<ExpirableClass, "expireAfter" | "deleteExpiredAfter"> {
          markExpired(): Promise<void>;
          expiredFor<T extends Base>(
            this: ModelClass<T>,
            time?: Duration | number,
          ): ActiveRecordRelation<T>;
          deleteAllExpiredFor(time: Duration | number): Promise<number>;
          deleteAllExpired(): Promise<number>;
        }
      }
    }
  }
}
