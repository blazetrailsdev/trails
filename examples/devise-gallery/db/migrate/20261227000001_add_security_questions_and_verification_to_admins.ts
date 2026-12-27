import { Migration } from "@blazetrails/activerecord";

export class AddSecurityQuestionsAndVerificationToAdmins extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("security_questions", (t) => {
      t.string("locale", { null: false });
      t.string("name", { null: false });
    });

    await this.addColumn("admins", "security_question_id", "integer");
    await this.addColumn("admins", "security_question_answer", "string");

    await this.addColumn("admins", "paranoid_verification_code", "string");
    await this.addColumn("admins", "paranoid_verification_attempt", "integer", { default: 0 });
    await this.addColumn("admins", "paranoid_verified_at", "datetime");
    await this.addIndex("admins", "paranoid_verification_code");
    await this.addIndex("admins", "paranoid_verified_at");
  }
}
