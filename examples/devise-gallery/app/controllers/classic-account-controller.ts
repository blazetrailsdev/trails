import { ApplicationController } from "./application-controller.ts";
import { User } from "../models/user.ts";

export class ClassicAccountController extends ApplicationController {
  declare account: User | null;
  declare lockedOut: User | null;

  static {
    this.layout("plugin");
  }

  async show(): Promise<void> {
    this.account = await this.currentUser();
    this.lockedOut = await this.lockedOutUser();
  }
}
