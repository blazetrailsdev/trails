import { Everything } from "./everything.ts";

/** An account with every module, whose password is in the source. Production never creates it. */
export class SeededEverything {
  static readonly EMAIL = "katherine@example.com";
  static readonly PASSWORD = "Friendship-7";

  /** Creates the account anew, confirmed, with no second factor and linked to its OmniAuth provider. */
  static async restore(): Promise<void> {
    await Everything.transaction(async () => {
      await Everything.destroyBy({ email: this.EMAIL });
      const everything = new Everything({
        email: this.EMAIL,
        password: this.PASSWORD,
        passwordConfirmation: this.PASSWORD,
      });
      everything.identities.build({
        provider: "everything_developer",
        uid: this.EMAIL,
        email: this.EMAIL,
      });
      everything.skipConfirmationBang();
      await everything.saveBang();
    });
  }
}
