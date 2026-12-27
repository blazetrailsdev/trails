import { Admin } from "./admin.ts";

/** The one admin, whose password the page shows. Production never creates it. */
export class SeededAdmin {
  static readonly EMAIL = "margaret@example.com";
  static readonly PASSWORD = "Apollo-11";

  /**
   * Creates the account anew. Deleting the old one also deletes its earlier passwords,
   * which `passwordArchivable` would otherwise refuse, the first one included.
   */
  static async restore(): Promise<void> {
    await Admin.transaction(async () => {
      await Admin.destroyBy({ email: this.EMAIL });
      await Admin.createBang({
        email: this.EMAIL,
        password: this.PASSWORD,
        passwordConfirmation: this.PASSWORD,
      });
    });
  }
}
