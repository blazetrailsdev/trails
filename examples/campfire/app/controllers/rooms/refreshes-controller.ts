import { include } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { ApplicationController } from "../application-controller.ts";
import { RoomScoped } from "../concerns/room-scoped.ts";
import type { Room } from "../../models/room.ts";

interface MessagesScope {
  withPresentation(): MessagesScope;
  without(records: unknown): MessagesScope;
  pageCreatedSince(time: Time): Promise<unknown>;
  pageUpdatedSince(time: Time): Promise<unknown>;
}

export class RefreshesController extends ApplicationController {
  declare room: Room;
  declare lastUpdatedAt: Time;
  declare newMessages: unknown;
  declare updatedMessages: unknown;

  static {
    include(this, RoomScoped);

    this.beforeAction(":setLastUpdatedAt");
  }

  async show(): Promise<void> {
    const messages = this.room.messages as unknown as MessagesScope;
    this.newMessages = await messages.withPresentation().pageCreatedSince(this.lastUpdatedAt);
    this.updatedMessages = await messages
      .without(this.newMessages)
      .withPresentation()
      .pageUpdatedSince(this.lastUpdatedAt);
  }

  private setLastUpdatedAt(): void {
    this.lastUpdatedAt = Time.at(
      0,
      parseInt(String(this.params.get("since") ?? 0), 10) || 0,
      "millisecond",
    );
  }
}
