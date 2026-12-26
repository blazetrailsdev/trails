import type { Duration } from "@blazetrails/activesupport";
import type { Range } from "@blazetrails/ruby-compat/range";
import { ApplicationRecord } from "./application-record.ts";

export class User extends ApplicationRecord {
  declare static devise: (...modules: string[]) => void;
  declare static maximumAttempts: number;
  declare static passwordLength: Range;
  declare static timeoutIn: Duration;
  declare static unlockIn: Duration;
  declare static findForDatabaseAuthentication: (
    conditions: Record<string, unknown>,
  ) => Promise<User | null>;

  declare isAccessLocked: () => boolean;

  static {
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
  }
}
