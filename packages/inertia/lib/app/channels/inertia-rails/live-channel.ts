import "../../../constants.channels-inertia-rails-live-channel.generated.js";
import type { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { LiveStream } from "../../../live-stream.js";
import { InertiaRails } from "../../../namespaces.js";

interface LiveChannelHost {
  params: HashWithIndifferentAccess;
  streamFrom(name: string): unknown;
  reject(): unknown;
}

export const LiveChannel = {
  /** @internal */
  subscribed(this: LiveChannelHost): unknown {
    const name = LiveStream.verified(this.params.get("stream"));
    if (name != null) {
      return this.streamFrom(name);
    } else {
      return this.reject();
    }
  },
};
InertiaRails.LiveChannel = LiveChannel;
