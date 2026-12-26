import { Teammate } from "./teammate.ts";

/** The first teammate, whose password the page shows. Production never creates it. */
export class SeededTeammate {
  static readonly EMAIL = "grace@example.com";
  static readonly PASSWORD = "nanosecond";

  /** Creates the account, or puts back its password and its invitations left. */
  static async restore(): Promise<void> {
    const teammate = await Teammate.findOrInitializeBy({ email: this.EMAIL });
    if (!(await teammate.isValidPassword(this.PASSWORD))) {
      teammate.password = this.PASSWORD;
      teammate.passwordConfirmation = this.PASSWORD;
      teammate.skipPasswordChangeNotificationBang();
    }
    teammate.invitation_limit = Teammate.invitationLimit;
    await teammate.saveBang();
  }
}
