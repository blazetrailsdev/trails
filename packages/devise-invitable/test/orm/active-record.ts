import { Base, Migration, MigrationContext } from "@blazetrails/activerecord";
import { AbstractMysqlAdapter } from "@blazetrails/activerecord/connection-adapters/abstract-mysql-adapter.js";
import { Logger } from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import type { Devise } from "@blazetrails/devise";
import { File } from "@blazetrails/ruby-compat";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";
import { DeviseInvitable } from "../../lib/namespaces.js";
import type {} from "../../lib/models.js";

export type InviterModelClass = DeviseInvitable.Inviter.ClassMethods;

export interface InviterModel
  extends
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Registerable,
    Devise.Models.Validatable,
    DeviseInvitable.Inviter {
  email: string | null;
  encrypted_password: string | null;
  invitation_limit: number | null;
  invitations_count: number | null;
}

export interface InvitableModelClass
  extends
    Devise.Models.Invitable.ClassMethods,
    Pick<Devise.Models.DatabaseAuthenticatable.ClassMethods, "sendPasswordChangeNotification">,
    Pick<Devise.Models.Recoverable.ClassMethods, "resetPasswordByToken"> {}

export interface InvitableModel
  extends
    InviterModel,
    Devise.Models.Authenticatable,
    Devise.Models.Confirmable,
    Devise.Models.Recoverable,
    Devise.Models.Invitable {
  reset_password_token: string | null;
  reset_password_sent_at: Time | null;
  confirmation_token: string | null;
  confirmed_at: Time | null;
}

Migration.verbose = false;
Base.logger = new Logger(null);

await new MigrationContext(
  File.expandPath("../trails-app/db/migrate", import.meta.dirname),
).migrate();

const connection = await Base.leaseConnection();
if (connection instanceof AbstractMysqlAdapter && connection.isMariadb()) {
  const { User } = await import("../trails-app/app/models/user.js");
  (DeviseInvitable.Invitation as unknown as typeof Base).attribute("invite_key", "json");
  (User as unknown as typeof Base).attribute("options", "json");
}

export function useTransactionalTests(): void {
  fixtures({});
}
