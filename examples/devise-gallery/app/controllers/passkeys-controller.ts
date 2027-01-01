import { ApplicationController } from "./application-controller.ts";
import type { PasskeyUser } from "../models/passkey-user.ts";

export class PasskeysController extends ApplicationController {
  declare account: PasskeyUser | null;

  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {
    this.account = await this.currentPasskeyUser();
  }
}
