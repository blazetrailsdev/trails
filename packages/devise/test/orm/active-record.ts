import { beforeEach } from "vitest";
import { Base, Migration, Migrator } from "@blazetrails/activerecord";
import { Logger } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat";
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

Migration.verbose = false;
Base.logger = new Logger(null);
Base.includeRootInJson = true;

Migrator.migrationsPaths = [File.expandPath("../trails-app/db/migrate", import.meta.dirname)];
await Base.connectionPool().migrationContext.migrate();

export function useDeviseSchema(): void {
  fixtures({});

  beforeEach(() => {
    setupMailer();
  });
}
