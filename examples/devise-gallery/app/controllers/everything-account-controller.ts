import { ApplicationController } from "./application-controller.ts";
import type { Everything } from "../models/everything.ts";
import type { Identity } from "../models/identity.ts";

export class EverythingAccountController extends ApplicationController {
  declare account: Everything | null;
  declare identities: Identity[];

  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {
    this.account = await this.currentEverything();
    this.identities = (await this.account?.identities.order("id").toArray()) ?? [];
  }

  /** An expired password holds back this account's pages, as it does the strict account's. */
  override isIgnorePasswordExpire(): boolean {
    return false;
  }

  /** The same, for a pending verification code. */
  override isIgnoreParanoidVerificationCode(): boolean {
    return false;
  }
}
