import { Base } from "@blazetrails/actioncable/channel/base";
import { Notifications } from "@blazetrails/activesupport";
import { defineModule, prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";

function subscribeToChannel(this: Base): unknown {
  return Notifications.instrument(
    "subscribe.action_cable",
    notificationPayload.call(this, "subscribe"),
    () => rbCallSuper(this, subscribeToChannel),
  );
}

function unsubscribeFromChannel(this: Base): unknown {
  return Notifications.instrument(
    "unsubscribe.action_cable",
    notificationPayload.call(this, "unsubscribe"),
    () => rbCallSuper(this, unsubscribeFromChannel),
  );
}

/** @internal */
function notificationPayload(this: Base, methodName: string): Record<string, unknown> {
  return { channelClass: rbObjClassname(this), action: methodName };
}

export const ChannelInstrumentation = defineModule(
  { subscribeToChannel, unsubscribeFromChannel },
  {},
  { notificationPayload },
);

prepend(Base, ChannelInstrumentation);
