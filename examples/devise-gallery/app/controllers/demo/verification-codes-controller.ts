import { ApplicationController } from "../application-controller.ts";
import type { Admin } from "../../models/admin.ts";

/** "Ask me for a code": shows the code, which an admin would pass on by phone or in person. */
export class VerificationCodesController extends ApplicationController {
  declare admin: Admin;

  static {
    this.beforeAction(":authenticateAdminBang");
  }

  /** A code that is already waiting is shown again, so that a replaced one can be seen. */
  async create(): Promise<void> {
    this.admin = (await this.currentAdmin())!;
    if (!this.admin.isNeedParanoidVerification()) await this.admin.generateParanoidCode();
  }
}
