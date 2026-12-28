import { ApplicationController } from "../application-controller.ts";
import { User } from "../../models/user.ts";
import { LockedOutUser } from "./locked-out-user.ts";

/** "Let the lock run out": dates the lock on the account this visitor just locked. */
export class ExpiredLocksController extends ApplicationController {
  async create(): Promise<void> {
    const user = await LockedOutUser.find(this.session);
    if (user == null) {
      await this.redirectTo(this.userRootPath(), {
        alert: "You have not locked an account in this browser.",
        flash: { lang: "en" },
      });
      return;
    }

    await user.updateColumns({ locked_at: User.unlockIn.ago() });
    await this.redirectTo(this.userRootPath(), {
      notice: `The lock on ${user.email} has run out. Sign in with the right password.`,
      flash: { lang: "en" },
    });
  }
}
