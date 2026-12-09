import type { Parameters } from "@blazetrails/actionpack";
import { ApplicationController } from "../application-controller.ts";
import { Current } from "../../models/current.ts";
import type { Boost } from "../../models/boost.ts";
import type { Message } from "../../models/message.ts";

export class BoostsController extends ApplicationController {
  declare message: Message;
  declare boost: Boost;

  static {
    this.beforeAction(":setMessage");
    this.beforeAction(":setBoost", { only: "destroy" });
  }

  async index(): Promise<void> {}

  async new(): Promise<void> {}

  async create(): Promise<void> {
    this.boost = await this.message.boosts.createBang(
      (await this.boostParams()) as Record<string, unknown>,
    );

    await this.broadcastCreate();
    await this.redirectTo(this.messageBoostsUrl(this.message));
  }

  async destroy(): Promise<void> {
    await this.boost.destroyBang();

    await this.broadcastRemove();
  }

  protected async setMessage(): Promise<void> {
    this.message = await Current.user!.reachableMessages.find(this.params.get("message_id"));
  }

  protected async setBoost(): Promise<void> {
    this.boost = await this.message.boosts.findByBang({
      id: this.params.get("id"),
      booster: Current.user,
    });
  }

  protected async boostParams(): Promise<Parameters | Record<string, unknown>> {
    return (this.params.require("boost") as Parameters).permit("content");
  }

  protected async broadcastCreate(): Promise<void> {
    const message = await this.boost.message;
    await this.boost.broadcastAppendTo(await message.room, "messages", {
      target: this.helpers().domId(message, "boosts"),
      partial: "messages/boosts/boost",
      attributes: { maintainScroll: true },
    });
  }

  private async broadcastRemove(): Promise<void> {
    await this.boost.broadcastRemoveTo(await (await this.boost.message).room, "messages");
  }
}
