import { rbCallSuper } from "@blazetrails/ruby-compat";
import { RoomMessagesChannel } from "../room-messages-channel.ts";

export const RoomStreamsAreAuthorized = {
  async subscribed(this: {
    verifiedStreamNameFromParams(): unknown;
    reject(): unknown;
  }): Promise<unknown> {
    if (RoomMessagesChannel.isGuardedStream(this.verifiedStreamNameFromParams())) {
      return this.reject();
    } else {
      return await rbCallSuper(this, RoomStreamsAreAuthorized.subscribed);
    }
  },
};
