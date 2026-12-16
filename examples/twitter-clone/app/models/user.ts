import { ApplicationRecord } from "./application-record.ts";

export class User extends ApplicationRecord {
  declare static devise: (...modules: string[]) => void;

  declare skipConfirmationBang: () => void;
  declare lockAccessBang: () => Promise<boolean>;

  static {
    // Every Devise module but "omniauthable".
    this.devise(
      "databaseAuthenticatable",
      "registerable",
      "recoverable",
      "rememberable",
      "validatable",
      "confirmable",
      "lockable",
      "timeoutable",
      "trackable",
    );

    // Sign-in accepts a handle or an email in one `login` field
    // (`config.authenticationKeys = ["login"]`).
    this.attribute("login", "string");

    this.hasMany("tweets", { dependent: "destroy" });
    this.hasMany("activeFollows", {
      className: "Follow",
      foreignKey: "follower_id",
      dependent: "destroy",
    });
    this.hasMany("following", {
      through: "activeFollows",
      source: "followee",
      className: "User",
    });
    this.hasMany("passiveFollows", {
      className: "Follow",
      foreignKey: "followee_id",
      dependent: "destroy",
    });
    this.hasMany("followers", {
      through: "passiveFollows",
      source: "follower",
      className: "User",
    });

    this.validates("handle", { presence: true });
    this.validates("display_name", { presence: true });
    this.validatesUniquenessOf("handle", { caseSensitive: false });
  }

  /** Finds the account a sign-in's `login` names, matching it against the handle or the email. */
  static async findForDatabaseAuthentication(
    wardenConditions: Record<string, unknown>,
  ): Promise<User | null> {
    const { login, ...conditions } = wardenConditions;
    if (login != null) {
      const value = String(login).toLowerCase();
      return await this.where(conditions)
        .where("lower(handle) = :value OR lower(email) = :value", { value })
        .first();
    } else if ("handle" in conditions || "email" in conditions) {
      return await this.where(conditions).first();
    }
    return null;
  }
}
