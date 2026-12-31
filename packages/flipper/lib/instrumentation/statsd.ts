import { Notifications } from "@blazetrails/activesupport";
import { StatsdSubscriber } from "./statsd-subscriber.js";

Notifications.subscribe(/\.flipper$/, StatsdSubscriber);
