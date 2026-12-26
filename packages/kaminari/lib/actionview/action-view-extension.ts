import { Context } from "@blazetrails/actionview/context";
import { LogSubscriber } from "@blazetrails/actionview/log-subscriber";
import {
  include,
  IsolatedExecutionState,
  type NotificationEvent,
} from "@blazetrails/activesupport";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Paginator } from "../helpers/paginator.js";

export const LogSubscriberSilencer = {
  renderPartial(this: LogSubscriber, event: NotificationEvent): void {
    if (!IsolatedExecutionState.get("kaminari_rendering"))
      rbCallSuper(this, LogSubscriberSilencer.renderPartial, event);
  },
};

export const ActionViewExtension = { LogSubscriberSilencer };

include(Paginator, Context);

prepend(LogSubscriber, LogSubscriberSilencer);
