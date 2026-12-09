import { minutes } from "@blazetrails/activesupport";
import { RecordInvalid } from "@blazetrails/activerecord";
import { ApplicationController } from "./application-controller.ts";
import { Current } from "../models/current.ts";
import { Subscription } from "../models/push/subscription.ts";
import { User } from "../models/user.ts";

export class SessionsController extends ApplicationController {
  static {
    this.allowUnauthenticatedAccess({ only: ["new", "create"] });
    this.rateLimit({
      to: 10,
      within: minutes(3),
      only: "create",
      with: async function (this: SessionsController) {
        await this.renderRejection(":too_many_requests");
      },
    });

    this.beforeAction(":ensureUserExists", { only: "new" });
  }

  async new(): Promise<void> {}

  async create(): Promise<void> {
    try {
      const user = await User.active().authenticateBy({
        email_address: this.params.get("email_address"),
        password: this.params.get("password"),
      });
      if (user) {
        await this.startNewSessionFor(user);
        await this.redirectTo(await this.postAuthenticatingUrl());
      } else {
        await this.renderRejection(":unauthorized");
      }
    } catch (error) {
      if (!(error instanceof RecordInvalid)) throw error;
      await this.renderRejection(":unauthorized");
    }
  }

  async destroy(): Promise<void> {
    await this.removePushSubscription();
    await this.terminateCurrentSession();
    await this.redirectTo(this.rootUrl());
  }

  private async ensureUserExists(): Promise<void> {
    if (await User.isNone()) await this.redirectTo(this.firstRunUrl());
  }

  private async renderRejection(status: ":too_many_requests" | ":unauthorized"): Promise<void> {
    (await this.flash).now.set("alert", "Too many requests or unauthorized.");
    await this.render("new", { status });
  }

  private async removePushSubscription(): Promise<void> {
    const endpoint = this.params.get("push_subscription_endpoint");
    if (endpoint != null) {
      await Subscription.destroyBy({ endpoint, user_id: Current.user!.id });
    }
  }
}
