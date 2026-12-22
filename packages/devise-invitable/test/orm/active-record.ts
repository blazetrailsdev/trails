import { Base, Migration, MigrationContext } from "@blazetrails/activerecord";
import { AbstractMysqlAdapter } from "@blazetrails/activerecord/connection-adapters/abstract-mysql-adapter.js";
import { Logger } from "@blazetrails/activesupport";
import type { Time } from "@blazetrails/date";
import { File } from "@blazetrails/ruby-compat";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";
import { DeviseInvitable } from "../../lib/namespaces.js";
import type { InviterRecord } from "../../lib/inviter.js";
import type { InvitableClass, InvitableRecord } from "../../lib/models.js";

type Attributes = Record<string, unknown>;
type Block<T> = (invitable: T) => unknown;

export interface DeviseClass {
  devise(...modules: (string | Attributes)[]): void;
}

export interface InviterModelClass extends DeviseClass {
  invitationLimit: number | null;
}

export type InviterModel = Omit<InviterRecord, keyof Base> & {
  email: string | null;
  encrypted_password: string | null;
  password: string | null;
  passwordConfirmation: string | null;
  invitations_count: number | null;
};

export interface InvitableModelClass
  extends DeviseClass, Omit<InvitableClass, "new" | "name" | "toAdapter" | "setCallback"> {
  sendPasswordChangeNotification: boolean;
  inviteBang<T>(
    this: new () => T,
    attributes?: Attributes,
    invitedBy?: unknown,
    options?: Attributes,
    block?: Block<T>,
  ): Promise<T>;
  inviteMailBang(attributes?: Attributes, invitedBy?: unknown): Promise<unknown>;
  acceptInvitationBang<T>(this: new () => T, attributes?: Attributes): Promise<T>;
  resetPasswordByToken<T>(this: new () => T, attributes?: Attributes): Promise<T>;
  beforeInvitationCreated(...args: unknown[]): void;
  afterInvitationCreated(...args: unknown[]): void;
  beforeInvitationAccepted(...args: unknown[]): void;
  afterInvitationAccepted(...args: unknown[]): void;
  createdByInvite(): ReturnType<typeof Base.all>;
  invitationNotAccepted(): ReturnType<typeof Base.all>;
  invitationAccepted(): ReturnType<typeof Base.all>;
  noActiveInvitation(): ReturnType<typeof Base.all>;
}

export type InvitableModel = Omit<InvitableRecord, keyof Base> &
  InviterModel & {
    reset_password_sent_at: Time | null;
    confirmation_token: string | null;
    isConfirmed(): boolean;
    isValidPassword(password: string | null): Promise<unknown>;
    confirm(): Promise<unknown>;
    resetPassword(newPassword: string, newPasswordConfirmation: string): Promise<unknown>;
  };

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
