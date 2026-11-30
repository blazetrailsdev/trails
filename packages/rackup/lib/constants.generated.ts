import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./handler.js";
import * as m1 from "./lobster.js";
import * as m2 from "./plugin/tmp-restart.js";
import * as m3 from "./server.js";
import * as m4 from "./stream.js";

defineConstants([
  [() => m0, "Handler", "Rackup::Handler"],
  [() => m1, "Lobster", "Rackup::Lobster"],
  [() => m2, "TmpRestart", "Rackup::Plugin::TmpRestart"],
  [() => m3, "Server", "Rackup::Server"],
  [() => m3, "Options", "Rackup::Server::Options"],
  [() => m4, "Stream", "Rackup::Stream"],
  [() => m4, "Reader", "Rackup::Stream::Reader"],
]);
