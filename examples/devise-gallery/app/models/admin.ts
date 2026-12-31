import { ApplicationRecord } from "./application-record.ts";

export class Admin extends ApplicationRecord {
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
