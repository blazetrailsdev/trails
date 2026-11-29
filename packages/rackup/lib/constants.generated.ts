import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./handler.js";
import * as m1 from "./lobster.js";
import * as m2 from "./plugin.js";
import * as m3 from "./server.js";
import * as m4 from "./stream.js";

defineConstants([
  [() => m2, "Events", "Rackup::Events"],
  [() => m0, "Handler", "Rackup::Handler"],
  [() => m1, "Lobster", "Rackup::Lobster"],
  [() => m2, "LogWriter", "Rackup::LogWriter"],
  [() => m2, "Plugin", "Rackup::Plugin"],
  [() => m2, "PluginLoader", "Rackup::PluginLoader"],
  [() => m2, "PluginRegistry", "Rackup::PluginRegistry"],
  [() => m3, "Server", "Rackup::Server"],
  [() => m3, "Options", "Rackup::Server::Options"],
  [() => m4, "Stream", "Rackup::Stream"],
  [() => m4, "Reader", "Rackup::Stream::Reader"],
  [() => m2, "UnknownPlugin", "Rackup::UnknownPlugin"],
]);
