import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import "../poll.js";

warn(
  "DEPRECATION WARNING: Flipper::Adapters::Poll::Poller is deprecated. Use Flipper::Poller instead.",
);
