import { ApplicationController } from "../application-controller.ts";
import type { Member } from "../../models/member.ts";

/** "Make an expired link": signs out, and shows a link that ran out a minute ago. */
export class ExpiredMagicLinksController extends ApplicationController {
  declare member: Member;
  declare token: string;

  static {
    this.beforeAction(":authenticateMemberBang");
  }

  async create(): Promise<void> {
    this.member = (await this.currentMember())!;
    const expiresAt = Temporal.Now.instant().subtract({ minutes: 1 });
    this.token = this.member.encodePasswordlessToken({ expiresAt });
    await this.signOut("member");
  }
}
