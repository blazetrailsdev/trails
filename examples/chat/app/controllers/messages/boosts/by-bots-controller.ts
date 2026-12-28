import { include, isBlank } from "@blazetrails/activesupport";
import { RecordNotFound } from "@blazetrails/activerecord";
import { BoostsController } from "../boosts-controller.ts";
import { RawRequestBody } from "../../concerns/raw-request-body.ts";
import { Current } from "../../../models/current.ts";
import type { Message } from "../../../models/message.ts";

export class ByBotsController extends BoostsController {
  /** @internal */
  declare protected rawRequestBody: (typeof RawRequestBody)["rawRequestBody"];

  static {
    include(this, RawRequestBody);

    this.allowBotAccess({ only: ["create", "destroy"] });

    this.beforeAction(":ensureContentPresent", { only: "create" });
  }

  override async create(): Promise<void> {
    this.boost = await this.message.boosts.createBang(await this.boostParams());

    await this.broadcastCreate();
    await this.render("show", { status: ":created" });
  }

  protected override async setMessage(): Promise<void> {
    const room = await Current.user!.rooms.findBy({ id: this.params.get("room_id") });
    if (room) {
      this.message = (await room.messages.findBy({ id: this.params.get("message_id") })) as Message;
    }

    if (!this.message) await this.head(":not_found");
  }

  protected override async setBoost(): Promise<void> {
    try {
      await super.setBoost();
    } catch (error) {
      if (!(error instanceof RecordNotFound)) throw error;
      await this.head(":not_found");
    }
  }

  private async ensureContentPresent(): Promise<void> {
    if (isBlank(await this.rawRequestBody())) {
      await this.head(":unprocessable_content");
    }
  }

  protected override async boostParams(): Promise<Record<string, unknown>> {
    return { content: await this.rawRequestBody() };
  }
}
