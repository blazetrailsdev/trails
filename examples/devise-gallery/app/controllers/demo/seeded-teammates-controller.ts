import { ApplicationController } from "../application-controller.ts";
import { SeededTeammate } from "../../models/seeded-teammate.ts";

/** "Reset this account": puts the first teammate back as seeded. */
export class SeededTeammatesController extends ApplicationController {
  async create(): Promise<void> {
    await SeededTeammate.restore();
    await this.redirectTo(this.teammateRootPath(), {
      notice: `${SeededTeammate.EMAIL} has its first password and all its invitations again.`,
      flash: { lang: "en" },
    });
  }
}
