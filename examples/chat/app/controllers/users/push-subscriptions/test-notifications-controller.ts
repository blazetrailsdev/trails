import { SecureRandom } from "@blazetrails/ruby-compat";
import { ApplicationController } from "../../application-controller.ts";
import { Current } from "../../../models/current.ts";
import type { Subscription } from "../../../models/push/subscription.ts";

export class TestNotificationsController extends ApplicationController {
  declare pushSubscription: Subscription;

  static {
    this.beforeAction(":setPushSubscription");
  }

  /** @missingRailsArgs notification — PERMANENT */
  async create(): Promise<void> {
    await (
      await this.pushSubscription.notification({
        title: "Chat Test",
        body: SecureRandom.uuid(),
        path: this.userPushSubscriptionsUrl(),
      })
    ).deliver();
    await this.redirectTo(this.userPushSubscriptionsUrl());
  }

  private async setPushSubscription(): Promise<void> {
    this.pushSubscription = await Current.user!.pushSubscriptions.find(
      this.params.get("push_subscription_id"),
    );
  }
}
