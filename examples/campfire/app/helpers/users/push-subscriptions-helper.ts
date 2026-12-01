import { Digest } from "@blazetrails/ruby-compat";
import { Current } from "../../models/current.ts";

export const PushSubscriptionsHelper = {
  pushSubscriptionSessionMarker(): string | null {
    const session = Current.session;
    if (session) {
      return Digest.SHA256.hexdigest(
        `push-subscription-session-${session.id}-${session.created_at.toF()}`,
      );
    }
    return null;
  },
};
