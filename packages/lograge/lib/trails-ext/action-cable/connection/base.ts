import { Base } from "@blazetrails/actioncable/connection/base";
import type { Request } from "@blazetrails/actionpack";
import { Notifications } from "@blazetrails/activesupport";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";

function handleOpen(this: Base): unknown {
  return Notifications.instrument(
    "connect.action_cable",
    notificationPayload.call(this, "connect"),
    () => rbCallSuper(this, handleOpen),
  );
}

function handleClose(this: Base): unknown {
  return Notifications.instrument(
    "disconnect.action_cable",
    notificationPayload.call(this, "disconnect"),
    () => rbCallSuper(this, handleClose),
  );
}

function notificationPayload(this: Base, methodName: string): Record<string, unknown> {
  const { request } = this as unknown as { request: Request };
  return { connectionClass: rbObjClassname(this), action: methodName, data: request.params };
}

export const ConnectionInstrumentation = { handleOpen, handleClose, notificationPayload };

prepend(Base, ConnectionInstrumentation);
