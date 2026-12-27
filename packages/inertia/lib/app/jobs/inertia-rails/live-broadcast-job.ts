import "../../../constants.jobs-inertia-rails-live-broadcast-job.generated.js";
import { Base } from "@blazetrails/activejob";
import { LiveBroadcast } from "../../../live-broadcast.js";
import { InertiaRails } from "../../../namespaces.js";

export class LiveBroadcastJob extends Base {
  async perform(names: string[], socketId: string | null): Promise<void> {
    await LiveBroadcast.publish(names, { socketId });
  }
}
InertiaRails.LiveBroadcastJob = LiveBroadcastJob;
