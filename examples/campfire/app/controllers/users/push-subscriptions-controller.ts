import type { Parameters } from "@blazetrails/actionpack";
import { ApplicationController } from "../application-controller.ts";
import { Current } from "../../models/current.ts";
import { Subscription } from "../../models/push/subscription.ts";
import { Session } from "../../models/session.ts";
import type { User } from "../../models/user.ts";

export class PushSubscriptionsController extends ApplicationController {
  declare pushSubscriptions: User["pushSubscriptions"];

  static {
    this.beforeAction(":setPushSubscriptions");
  }

  async index(): Promise<void> {}

  async create(): Promise<void> {
    const subscription = await this.pushSubscriptions.findOrInitializeBy(
      this.pushSubscriptionParams() as never,
    );
    if (subscription.isNewRecord()) subscription.user_agent = this.request.userAgent;

    if (await subscription.isValid()) {
      await this.head((await this.registerWhileSignedIn(subscription)) ? ":ok" : ":unauthorized");
    } else {
      await this.head(":unprocessable_entity");
    }
  }

  async destroy(): Promise<void> {
    await this.pushSubscriptions.destroyBy({ id: this.params.get("id") });
    await this.redirectTo(this.userPushSubscriptionsUrl());
  }

  private setPushSubscriptions(): void {
    this.pushSubscriptions = Current.user!.pushSubscriptions;
  }

  private async registerWhileSignedIn(subscription: Subscription): Promise<unknown> {
    return await Subscription.uncached(async () => {
      return await Subscription.transaction(async () => {
        if (await Session.isExists(Current.session!.id)) {
          const existing = await this.pushSubscriptions.findBy(
            this.pushSubscriptionParams() as never,
          );
          if (existing) {
            return await existing.touch();
          } else {
            return await subscription.saveBang({ validate: false });
          }
        }
        return null;
      });
    });
  }

  private pushSubscriptionParams(): Parameters {
    return (this.params.require("push_subscription") as Parameters).permit(
      "endpoint",
      "p256dh_key",
      "auth_key",
    );
  }
}
