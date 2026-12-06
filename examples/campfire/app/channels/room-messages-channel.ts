import { GlobalID } from "@blazetrails/globalid";
import { RecordNotFound } from "@blazetrails/activerecord";
import { isPresent } from "@blazetrails/activesupport";
import { extend, include } from "@blazetrails/ruby-compat";
import { StreamName } from "@blazetrails/turbo/app/channels/turbo/streams/stream-name.js";
import { Room } from "../models/room.ts";
import type { User } from "../models/user.ts";
import { Channel } from "./application-cable/channel.ts";

const STREAM_SUFFIX = "messages";

function splitTwo(streamName: unknown): [string, string | undefined] {
  const s = String(streamName ?? "");
  const i = s.indexOf(":");
  return i === -1 ? [s, undefined] : [s.slice(0, i), s.slice(i + 1)];
}

export class RoomMessagesChannel extends Channel {
  static readonly STREAM_SUFFIX = STREAM_SUFFIX;

  declare verifiedStreamNameFromParams: () => unknown;

  static {
    extend(this, StreamName);
    include(this, StreamName.ClassMethods);
  }

  static isGuardedStream(streamName: unknown): boolean {
    return splitTwo(streamName)[1] === STREAM_SUFFIX;
  }

  static async subscribableRoom(user: User, streamName: unknown): Promise<Room | null> {
    const [gidParam, suffix] = splitTwo(streamName);

    let room: Room | null;
    if (suffix === STREAM_SUFFIX && (room = await this.roomFrom(gidParam))) {
      return await user.rooms.findBy({ id: room.id });
    }
    return null;
  }

  private static async roomFrom(gidParam: string): Promise<Room | null> {
    try {
      return (await GlobalID.Locator.locate(gidParam, { only: Room })) as Room | null;
    } catch (e) {
      if (e instanceof RecordNotFound) return null;
      throw e;
    }
  }

  protected override async subscribed(): Promise<void> {
    const streamName = await this.authorizedStreamName();
    if (streamName) {
      this.streamFrom(streamName);
    } else {
      this.reject();
    }
  }

  private async authorizedStreamName(): Promise<string | null> {
    const streamName = this.verifiedStreamNameFromParams() as string | null;
    if (
      isPresent(streamName) &&
      (await RoomMessagesChannel.subscribableRoom(this.currentUser(), streamName))
    ) {
      return streamName;
    }
    return null;
  }
}
