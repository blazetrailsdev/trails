import { beforeAll, beforeEach } from "vitest";
import { Base, Schema } from "@blazetrails/activerecord";
import type { Time } from "@blazetrails/date";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";
import type {
  Authenticatable,
  Confirmable,
  DatabaseAuthenticatable,
  Lockable,
  Recoverable,
  Rememberable,
  Timeoutable,
  Trackable,
} from "../../lib/index.js";
import { setupMailer } from "../support/assertions.js";

export interface DeviseModel
  extends
    Omit<
      Authenticatable,
      | "isValidForAuthentication"
      | "serializableHash"
      | "inspect"
      | "isActiveForAuthentication"
      | "inactiveMessage"
      | "unauthenticatedMessage"
      | "authenticatableSalt"
    >,
    Omit<DatabaseAuthenticatable, "isSendEmailChangedNotification">,
    Omit<Confirmable, "isActiveForAuthentication" | "inactiveMessage">,
    Lockable,
    Recoverable,
    Rememberable,
    Timeoutable,
    Trackable {
  email: string | null;
  encrypted_password: string | null;
  reset_password_token: string | null;
  reset_password_sent_at: Time | null;
  remember_created_at: Time | null;
  sign_in_count: number | null;
  current_sign_in_at: Time | null;
  last_sign_in_at: Time | null;
  current_sign_in_ip: string | null;
  last_sign_in_ip: string | null;
  confirmation_token: string | null;
  confirmed_at: Time | null;
  confirmation_sent_at: Time | null;
  unconfirmed_email: string | null;
  failed_attempts: number | null;
  unlock_token: string | null;
  locked_at: Time | null;
  rawConfirmationToken(): string | null;
  deviseEmailBeforeLastSave: unknown;
  deviseEmailInDatabase: string | null;
  isDeviseSavedChangeToEmail(): unknown;
  isDeviseSavedChangeToEncryptedPassword(): unknown;
  isDeviseWillSaveChangeToEmail(): unknown;
  deviseUnconfirmedEmailWillChangeBang(): unknown;
  isDeviseRespondToAndWillSaveChangeToAttribute(attribute: string): unknown;
}

export function useDeviseSchema(): void {
  fixtures({});

  beforeEach(() => {
    setupMailer();
  });

  beforeAll(async () => {
    Base.includeRootInJson = true;

    await Schema.get(8.0).define({ version: 2010_04_01_102949 }, async (schema) => {
      await schema.createTable("admins", { force: true }, (t) => {
        t.string("email");
        t.string("encrypted_password");
        t.string("reset_password_token");
        t.datetime("reset_password_sent_at");
        t.datetime("remember_created_at");
        t.string("confirmation_token");
        t.datetime("confirmed_at");
        t.datetime("confirmation_sent_at");
        t.string("unconfirmed_email");
        t.datetime("locked_at");
        t.boolean("active", { default: false });
        t.datetime("created_at");
        t.datetime("updated_at");
      });

      await schema.createTable("users", { force: true }, (t) => {
        t.string("username");
        t.string("facebook_token");
        t.string("email", { default: "", null: false });
        t.string("encrypted_password", { default: "", null: false });
        t.string("reset_password_token");
        t.datetime("reset_password_sent_at");
        t.datetime("remember_created_at");
        t.integer("sign_in_count", { default: 0 });
        t.datetime("current_sign_in_at");
        t.datetime("last_sign_in_at");
        t.string("current_sign_in_ip");
        t.string("last_sign_in_ip");
        t.string("confirmation_token");
        t.datetime("confirmed_at");
        t.datetime("confirmation_sent_at");
        t.integer("failed_attempts", { default: 0 });
        t.string("unlock_token");
        t.datetime("locked_at");
        t.datetime("created_at");
        t.datetime("updated_at");
      });
    });
  });
}
