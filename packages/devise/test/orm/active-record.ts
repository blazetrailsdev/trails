import { beforeEach } from "vitest";
import { Base, Migration, MigrationContext } from "@blazetrails/activerecord";
import { Logger } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat";
import type { Time } from "@blazetrails/date";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";
import { setupMailer } from "../support/assertions.js";

export { DEVISE_ORM } from "../trails-app/config/boot.js";

export interface AdminColumns {
  email: string | null;
  encrypted_password: string | null;
  reset_password_token: string | null;
  reset_password_sent_at: Time | null;
  remember_created_at: Time | null;
  confirmation_token: string | null;
  confirmed_at: Time | null;
  confirmation_sent_at: Time | null;
  unconfirmed_email: string | null;
  locked_at: Time | null;
  active: boolean | null;
}

export interface UserColumns {
  username: string | null;
  facebook_token: string | null;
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
  failed_attempts: number | null;
  unlock_token: string | null;
  locked_at: Time | null;
  created_at: Time | null;
}

Migration.verbose = false;
Base.logger = new Logger(null);
Base.includeRootInJson = true;

const migratePath = File.expandPath("../trails-app/db/migrate", import.meta.dirname);
await new MigrationContext(migratePath).migrate();

export function useDeviseSchema(): void {
  fixtures({});

  beforeEach(() => {
    setupMailer();
  });
}
