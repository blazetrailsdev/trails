import { prepend } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import { StreamsChannel } from "@blazetrails/turbo/app/channels/turbo/streams-channel.js";
import { RoomStreamsAreAuthorized } from "../../app/channels/concerns/room-streams-are-authorized.ts";

Trails.application.config.toPrepare(() => {
  prepend(StreamsChannel, RoomStreamsAreAuthorized);
});
