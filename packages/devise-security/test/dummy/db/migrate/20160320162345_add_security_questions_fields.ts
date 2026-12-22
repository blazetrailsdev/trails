import { MIGRATION_CLASS } from "../../config/initializers/migration-class.js";

export class AddSecurityQuestionsFields extends MIGRATION_CLASS {
  async change(): Promise<void> {
    await this.addColumn("users", "locked_at", "datetime");
    await this.addColumn("users", "unlock_token", "string");
    await this.addColumn("users", "security_question_id", "integer");
    await this.addColumn("users", "security_question_answer", "string");
  }
}
