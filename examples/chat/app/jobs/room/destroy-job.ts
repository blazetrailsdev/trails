import { DeserializationError } from "@blazetrails/activejob";
import type { Room } from "../../models/room.ts";
import { ApplicationJob } from "../application-job.ts";

export class DestroyJob extends ApplicationJob {
  static {
    this.discardOn(DeserializationError);
  }

  async perform(room: Room, formerMemberIds: number[]): Promise<void> {
    await room.resetRemoteConnectionsOf(formerMemberIds);
    await room.destroyOneMessageAtATime();
  }
}
