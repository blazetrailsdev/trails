import { Base, Migration, MigrationContext, RecordInvalid } from "@blazetrails/activerecord";
import { Logger, type TimeWithZone } from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import { File } from "@blazetrails/ruby-compat";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";

export { DEVISE_ORM } from "../dummy/config/application.js";

export interface DeviseSecurityModel {
  password: string | null;
  passwordConfirmation: string | null;
  confirm(): Promise<unknown>;
  lockAccessBang(): Promise<unknown>;
  isNeedChangePassword(): boolean;
  isPasswordExpired(): boolean;
  isPasswordTooOld(): boolean;
  isPasswordChangeRequested(): boolean;
  needChangePasswordBang(): Promise<unknown>;
  expirePasswordBang(): Promise<unknown>;
  isNeedParanoidVerification(): boolean;
  generateParanoidCode(): Promise<unknown>;
  verifyCode(code: string | null): Promise<unknown>;
  paranoidAttemptsRemaining(): number;
  archiveCount(): number;
  isSkipSessionLimitable(): boolean;
  updateUniqueSessionIdBang(uniqueSessionId: string): Promise<unknown>;
  email: string | null;
  username: string | null;
  locked_at: Time | null;
  password_changed_at: Time | TimeWithZone | null;
  paranoid_verification_code: string | null;
  paranoid_verification_attempt: number | null;
  paranoid_verified_at: Time | null;
  security_question_answer: string | null;
  unique_session_id: string | null;
  updateWithPassword(params: object): Promise<unknown>;
}

Migration.verbose = false;
Base.logger = new Logger(null);

await new MigrationContext(File.expandPath("../dummy/db/migrate", import.meta.dirname)).migrate();

export function useDatabaseCleaner(): void {
  fixtures({});
}

export const ORMInvalidRecordException = RecordInvalid;
