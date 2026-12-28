import { ApplicationController } from "../application-controller.ts";
import { Admin } from "../../models/admin.ts";

/** "Expire my account": dates the last activity as long ago as an account lasts. */
export class ExpiredAccountsController extends ApplicationController {
  static {
    this.beforeAction(":authenticateAdminBang");
  }

  /** Signs out, since the next page would count as activity. */
  async create(): Promise<void> {
    const admin = (await this.currentAdmin())!;
    await admin.updateColumns({ last_activity_at: Admin.expireAfter.ago() });
    await this.signOut("admin");
    await this.redirectTo(this.adminRootPath(), {
      notice: `${admin.email} has expired, and is signed out. Its next sign-in is refused.`,
      flash: { lang: "en" },
    });
  }
}
