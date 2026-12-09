import { include, isPresent, stripThenable } from "@blazetrails/activesupport";
import type { Parameters } from "@blazetrails/actionpack";
import { RecordNotFound, type Relation } from "@blazetrails/activerecord";
import { SetCurrent } from "@blazetrails/activestorage";
import { ApplicationController } from "./application-controller.ts";
import { RoomScoped } from "./concerns/room-scoped.ts";
import { Current } from "../models/current.ts";
import type { Membership } from "../models/membership.ts";
import { Message } from "../models/message.ts";
import type { Room } from "../models/room.ts";
import type { User } from "../models/user.ts";

interface MessagesScope {
  withPresentation(): MessagesScope;
  find(id: unknown): Promise<Message>;
  pageBefore(message: Message): Promise<Message[]>;
  pageAfter(message: Message): Promise<Message[]>;
  lastPage(): Promise<Message[]>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface MessagesController {
  setRoom(): Promise<void>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class MessagesController extends ApplicationController {
  declare membership: Membership;
  declare room: Room;
  declare message: Message;
  declare messages: Message[];

  static {
    include(this, SetCurrent);
    include(this, RoomScoped);

    this.beforeAction(":setRoom", { except: "create" });
    this.beforeAction(":setMessage", { only: ["show", "edit", "update", "destroy"] });
    this.beforeAction(":ensureCanAdminister", { only: ["edit", "update", "destroy"] });

    this.layout(false, { only: "index" });
  }

  async index(): Promise<void> {
    this.messages = await this.findPagedMessages();

    if (this.messages.length > 0) {
      await this.freshWhen(this.messages);
    } else {
      await this.head(":no_content");
    }
  }

  async create(): Promise<void> {
    try {
      await this.setRoom();
      this.message = await (
        this.room.messages as unknown as typeof Message
      ).createWithAttachmentBang((await this.messageParams()) as never);

      await this.message.broadcastCreate();
      await this.deliverWebhooksToBots();
    } catch (error) {
      if (!(error instanceof RecordNotFound)) throw error;
      await this.render({ action: "room_not_found" });
    }
  }

  async show(): Promise<void> {}

  async edit(): Promise<void> {}

  async update(): Promise<void> {
    await this.message.updateBang(await this.messageParams());

    await this.message.broadcastReplaceTo(this.room, "messages", {
      target: [this.message, "presentation"],
      partial: "messages/presentation",
      attributes: { maintainScroll: true },
    });

    await this.respondTo((format) => {
      format.html(() => this.redirectTo(this.roomMessageUrl(this.room, this.message)));
      format.json(() => this.render("show"));
    });
  }

  async destroy(): Promise<void> {
    await this.message.destroy();
    await this.message.broadcastRemove();
  }

  protected async setMessage(): Promise<void> {
    this.message = await (this.room.messages as unknown as MessagesScope).find(
      this.params.get("id"),
    );
  }

  override async ensureCanAdminister(): Promise<void> {
    if (!Current.user!.isCanAdminister(this.message)) await this.head(":forbidden");
  }

  protected async findPagedMessages(): Promise<Message[]> {
    const messages = this.room.messages as unknown as MessagesScope;
    if (isPresent(this.params.get("before"))) {
      return await messages
        .withPresentation()
        .pageBefore(await messages.find(this.params.get("before")));
    } else if (isPresent(this.params.get("after"))) {
      return await messages
        .withPresentation()
        .pageAfter(await messages.find(this.params.get("after")));
    } else {
      return await messages.withPresentation().lastPage();
    }
  }

  protected async messageParams(): Promise<Parameters | Record<string, unknown>> {
    return (this.params.require("message") as Parameters).permit(
      "body",
      "attachment",
      "client_message_id",
    );
  }

  private async deliverWebhooksToBots(): Promise<void> {
    for (const bot of await (await this.botsEligibleForWebhook())
      .excluding(await this.message.creator)
      .toArray()) {
      await bot.deliverWebhookLater(this.message);
    }
  }

  private async botsEligibleForWebhook(): Promise<Omit<Relation<User, boolean>, "then">> {
    return stripThenable(
      this.room.isDirect()
        ? (this.room.users as unknown as { activeBots(): Relation<User, boolean> }).activeBots()
        : (
            (await this.message.mentionees()) as unknown as {
              activeBots(): Relation<User, boolean>;
            }
          ).activeBots(),
    );
  }
}
