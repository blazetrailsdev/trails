import type { Message } from "../../models/message.ts";
import type { Room } from "../../models/room.ts";
import { MessagePusher } from "../../models/room/message-pusher.ts";
import { ApplicationJob } from "../application-job.ts";

export class PushMessageJob extends ApplicationJob {
  async perform(room: Room, message: Message): Promise<void> {
    await new MessagePusher({ room, message }).push();
  }
}
