import { Base, Migration, MigrationContext, RecordInvalid } from "@blazetrails/activerecord";
import { Logger, type TimeWithZone } from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import type { Devise } from "@blazetrails/devise";
import { File } from "@blazetrails/ruby-compat";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";
import type {} from "../../lib/index.js";

export { DEVISE_ORM } from "../dummy/config/application.js";

export interface DeviseSecurityModel
  extends
    Devise.Models.Authenticatable,
    Devise.Models.Confirmable,
    Devise.Models.Expirable,
    Devise.Models.Lockable,
    Devise.Models.ParanoidVerification,
    Devise.Models.PasswordArchivable,
    Devise.Models.PasswordExpirable,
    Devise.Models.SecureValidatable,
    Devise.Models.SessionLimitable {
  email: string | null;
  username: string | null;
  locked_at: Time | null;
  password_changed_at: Time | TimeWithZone | null;
  paranoid_verification_code: string | null;
  paranoid_verification_attempt: number | null;
  paranoid_verified_at: Time | null;
  security_question_answer: string | null;
  unique_session_id: string | null;
}

Migration.verbose = false;
Base.logger = new Logger(null);

await new MigrationContext(File.expandPath("../dummy/db/migrate", import.meta.dirname)).migrate();

export function useDatabaseCleaner(): void {
  fixtures({});
}

export const ORMInvalidRecordException = RecordInvalid;
