import type { Duration } from "@blazetrails/activesupport";
import type { Range } from "@blazetrails/ruby-compat/range";
import { ApplicationRecord } from "./application-record.ts";

export class Admin extends ApplicationRecord {
  declare static devise: (...modules: string[]) => void;
  declare static expireAfter: Duration;
  declare static expirePasswordAfter: Duration;
  declare static maximumAttempts: number;
  declare static passwordArchivingCount: number;
  declare static passwordComplexity: Record<string, number>;
  declare static passwordLength: Range;

  declare expirePasswordBang: () => Promise<unknown>;
  declare generateParanoidCode: () => Promise<unknown>;
  declare isNeedParanoidVerification: () => boolean;
  declare updateUniqueSessionIdBang: (uniqueSessionId: string) => Promise<unknown>;

  static {
    this.devise(
      "databaseAuthenticatable",
      "recoverable",
      "lockable",
      "secureValidatable",
      "passwordExpirable",
      "passwordArchivable",
      "sessionLimitable",
      "expirable",
      "securityQuestionable",
      "paranoidVerification",
    );
  }
}
