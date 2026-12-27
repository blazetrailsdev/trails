import { ApplicationController } from "./application-controller.ts";
import type { Admin } from "../models/admin.ts";

export class StrictAccountController extends ApplicationController {
  declare account: Admin | null;

  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {
    this.account = await this.currentAdmin();
  }

  /** The one page that an expired password holds back. */
  protected override isIgnorePasswordExpire(): boolean {
    return false;
  }

  /** The same, for a pending verification code. */
  protected override isIgnoreParanoidVerificationCode(): boolean {
    return false;
  }
}
