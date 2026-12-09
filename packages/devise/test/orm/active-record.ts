import { afterAll, beforeAll, beforeEach } from "vitest";
import { Base, Schema } from "@blazetrails/activerecord";
import { hours, I18n } from "@blazetrails/activesupport";
import { CachingKeyGenerator, KeyGenerator } from "@blazetrails/activesupport/key-generator";
import type { Time } from "@blazetrails/date";
import { ensureCanonicalTables } from "../../../activerecord/test/support/canonical-table-rebuild.js";
import { ambientConnection } from "../../../activerecord/test/support/rocket-tables.js";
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
import { Devise, TokenGenerator } from "../../lib/index.js";
import { en } from "../../lib/config/locales/en.js";
import { setupMailer } from "../support/assertions.js";

export { DEVISE_ORM } from "../trails-app/config/boot.js";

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

  let includeRootInJson: typeof Base.includeRootInJson;

  beforeEach(() => {
    setupMailer();
  });

  beforeAll(async () => {
    includeRootInJson = Base.includeRootInJson;
    Base.includeRootInJson = true;
    I18n.backend().storeTranslations("en", en);
    Devise.secretKey =
      "d9eb5171c59a4c817f68b0de27b8c1e340c2341b52cdbc60d3083d4e8958532" +
      "18dcc5f589cafde048faec956b61f864b9b5513ff9ce29bf9e5d58b0f234f8e3b";
    Devise.tokenGenerator ??= new TokenGenerator(
      new CachingKeyGenerator(new KeyGenerator(Devise.secretKey)),
    );
    Devise.caseInsensitiveKeys = ["email"];
    Devise.stripWhitespaceKeys = ["email"];
    Devise.httpAuthenticatable = true;
    Devise.stretches = 1;
    Devise.resetPasswordWithin = hours(2);
    Devise.pepper =
      "d142367154e5beacca404b1a6a4f8bc52c6fdcfa3ccc3cf8eb49f3458a688ee6" +
      "ac3b9fae488432a3bfca863b8a90008368a9f3a3dfbe5a962e64b6ab8f3a3a1a";

    await Schema.get(8.0).define({}, async (schema) => {
      await schema.createTable("users", { force: true }, (t) => {
        t.string("username");
        t.string("facebook_token");

        t.string("email", { null: false, default: "" });
        t.string("encrypted_password", { null: false, default: "" });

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

        t.timestamps({ null: false });
      });

      await schema.createTable("admins", { force: true }, (t) => {
        t.string("email", { null: true });
        t.string("encrypted_password", { null: true });

        t.string("reset_password_token");
        t.datetime("reset_password_sent_at");

        t.datetime("remember_created_at");

        t.string("confirmation_token");
        t.datetime("confirmed_at");
        t.datetime("confirmation_sent_at");
        t.string("unconfirmed_email");

        t.datetime("locked_at");

        t.boolean("active", { default: false });

        t.timestamps({ null: false });
      });
    });
  });

  afterAll(async () => {
    Base.includeRootInJson = includeRootInJson;
    const connection = await ambientConnection();
    await connection.dropTable("users");
    await connection.dropTable("admins");
    await ensureCanonicalTables(connection, ["users"]);
  });
}
