import { StreamsChannel } from "@blazetrails/turbo/app/channels/turbo/streams-channel.js";
import { stdout } from "@blazetrails/ruby-compat";

import { Room } from "../../app/models/room.ts";
import { User } from "../../app/models/user.ts";

const userRooms: string[] = [];
for (const user of await User.order("id").toArray()) {
  userRooms.push(StreamsChannel.signedStreamName([user, "rooms"]));
}

stdout.write(
  `${JSON.stringify({
    rooms: StreamsChannel.signedStreamName("rooms"),
    roomMessages: StreamsChannel.signedStreamName([await Room.find(1), "messages"]),
    userRooms,
  })}\n`,
);
