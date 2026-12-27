import { ApplicationController } from "./application-controller.ts";
import type { User } from "../models/user.ts";

export class DeveloperSignInController extends ApplicationController {
  declare account: User | null;

  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {
    this.account = await this.currentUser();
  }
}
