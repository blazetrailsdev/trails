import { ApplicationController } from "../application-controller.ts";
import { SeededAdmin } from "../../models/seeded-admin.ts";

/** "Reset this account": puts the admin back as seeded. */
export class SeededAdminsController extends ApplicationController {
  async create(): Promise<void> {
    await this.signOut("admin");
    await SeededAdmin.restore();
    await this.redirectTo(this.adminRootPath(), {
      notice: `${SeededAdmin.EMAIL} is as it was at first. Sign in with its first password.`,
      flash: { lang: "en" },
    });
  }
}
