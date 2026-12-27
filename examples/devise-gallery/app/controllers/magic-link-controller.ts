import { ApplicationController } from "./application-controller.ts";
import type { Member } from "../models/member.ts";

export class MagicLinkController extends ApplicationController {
  declare member: Member | null;

  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {
    this.member = await this.currentMember();
  }
}
