import { ApplicationController } from "../application-controller.ts";
import { User } from "../../models/user.ts";

/** "Pretend I was idle": dates this session's last request as long ago as Devise allows. */
export class IdleSessionsController extends ApplicationController {
  static {
    this.beforeAction(":authenticateUserBang");
  }

  /** Renders, since a redirect would itself be the next request, and time out. */
  async create(): Promise<void> {
    if (User.timeoutIn == null) {
      await this.redirectTo(this.userRootPath(), { notice: "Sessions here never time out." });
      return;
    }
    const session = (await this.userSession())!;
    session.last_request_at = User.timeoutIn.ago().toI();
  }
}
