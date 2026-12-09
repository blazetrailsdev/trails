import type { Message } from "../../models/message.ts";
import { ApplicationJob } from "../application-job.ts";

export class BroadcastUnreadRoomJob extends ApplicationJob {
  async perform(message: Message): Promise<void> {
    await message.broadcastUnreadRoom();
  }
}
