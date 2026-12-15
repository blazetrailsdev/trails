import type { Page } from "../models/message/pagination.ts";
import { isPresent } from "@blazetrails/activesupport";
import type { Parameters } from "@blazetrails/actionpack";
import { ApplicationController } from "./application-controller.ts";
import { Current } from "../models/current.ts";
import type { Message } from "../models/message.ts";
import type { Room } from "../models/room.ts";

export class RoomsController extends ApplicationController {
  declare room: Room;
  declare messages: Page;

  static {
    this.beforeAction(":setRoom", { only: ["show", "destroy"] });
    this.beforeAction(":ensureCanAdminister", { only: ["destroy"] });
    this.beforeAction(":rememberLastRoomVisited", { only: "show" });
  }

  async index(): Promise<void> {
    await this.redirectTo(this.roomUrl(await Current.user!.rooms.last()));
  }

  async show(): Promise<void> {
    this.messages = await this.findMessages();
  }

  async destroy(): Promise<void> {
    await this.room.destroyLater();

    await this.broadcastRemoveRoom();
    await this.redirectTo(this.rootUrl());
  }

  protected async setRoom(): Promise<void> {
    const room = await this.roomScope().findBy({
      id: this.params.get("room_id") ?? this.params.get("id"),
    });
    if (room) {
      this.room = room;
    } else {
      await this.redirectTo(this.rootUrl(), { alert: "Room not found or inaccessible" });
    }
  }

  protected roomScope(): { findBy(attrs: Record<string, unknown>): Promise<Room | null> } {
    return Current.user!.rooms;
  }

  override async ensureCanAdminister(): Promise<void> {
    if (!Current.user!.isCanAdminister(this.room)) await this.head(":forbidden");
  }

  protected async ensurePermissionToCreateRooms(): Promise<void> {
    if (
      // Upstream rooms_controller.rb:41 reads `settings.restrict_room_creation_to_administrators?` (has_json, Rails 8.2); Rails 8.1.4.1 by operator ruling (2026-12-15).
      (await Current.account())!.isRestrictRoomCreationToAdministrators() &&
      !Current.user!.isAdministrator()
    ) {
      await this.head(":forbidden");
    }
  }

  private async findMessages(): Promise<Page> {
    const messages = (this.room.messages as unknown as MessagesScope).withPresentation();

    const messageId = this.params.get("message_id");
    let showFirstMessage: Message | null;
    if (isPresent(messageId) && (showFirstMessage = await messages.findBy({ id: messageId }))) {
      return (this.messages = await messages.pageAround(showFirstMessage));
    } else {
      return (this.messages = await messages.lastPage());
    }
  }

  protected roomParams(): Parameters {
    return (this.params.require("room") as Parameters).permit("name");
  }

  private async broadcastRemoveRoom(): Promise<void> {
    await this.broadcastRemoveTo("rooms", { target: [this.room, "list"] });
  }
}

interface MessagesScope {
  withPresentation(): MessagesScope;
  findBy(attrs: Record<string, unknown>): Promise<Message | null>;
  pageAround(message: Message): Promise<Page>;
  lastPage(): Promise<Page>;
}
