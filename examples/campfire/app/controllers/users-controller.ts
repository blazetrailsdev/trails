import type { Parameters } from "@blazetrails/actionpack";
import { RecordNotUnique } from "@blazetrails/activerecord";
import { ApplicationController } from "./application-controller.ts";
import { Current } from "../models/current.ts";
import { User } from "../models/user.ts";

export class UsersController extends ApplicationController {
  declare user: User;

  static {
    this.requireUnauthenticatedAccess({ only: ["new", "create"] });

    this.beforeAction(":setUser", { only: "show" });
    this.beforeAction(":verifyJoinCode", { only: ["new", "create"] });
  }

  async new(): Promise<void> {
    this.user = new User();
  }

  async create(): Promise<void> {
    try {
      this.user = await User.createBang(this.userParams());
      await this.startNewSessionFor(this.user);
      await this.redirectTo(this.rootUrl());
    } catch (error) {
      if (!(error instanceof RecordNotUnique)) throw error;
      await this.redirectTo(
        this.newSessionUrl({ email_address: this.userParams().get("email_address") }),
      );
    }
  }

  async show(): Promise<void> {}

  private async setUser(): Promise<void> {
    this.user = await User.find(this.params.get("id"));
  }

  private async verifyJoinCode(): Promise<void> {
    if ((await Current.account())!.join_code !== this.params.get("join_code")) {
      await this.head(":not_found");
    }
  }

  private userParams(): Parameters {
    return (this.params.require("user") as Parameters).permit(
      "name",
      "avatar",
      "email_address",
      "password",
    );
  }
}
