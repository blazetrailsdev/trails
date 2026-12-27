import { Admin } from "./admin.ts";
import { SecurityQuestion } from "./security-question.ts";

/** The one admin, whose password and security answer the page shows. Production never creates it. */
export class SeededAdmin {
  static readonly EMAIL = "margaret@example.com";
  static readonly PASSWORD = "Apollo-11";
  static readonly QUESTION = "What was the name of your first pet?";
  static readonly ANSWER = "Laika";

  /**
   * Creates the account anew. Deleting the old one also deletes its earlier passwords,
   * which `passwordArchivable` would otherwise refuse, the first one included. The new one has
   * no verification code pending.
   */
  static async restore(): Promise<void> {
    await Admin.transaction(async () => {
      await Admin.destroyBy({ email: this.EMAIL });
      const question = (await SecurityQuestion.findOrCreateByBang({
        locale: "en",
        name: this.QUESTION,
      }))!;
      await Admin.createBang({
        email: this.EMAIL,
        password: this.PASSWORD,
        passwordConfirmation: this.PASSWORD,
        security_question_id: question.id,
        security_question_answer: this.ANSWER,
      });
    });
  }
}
