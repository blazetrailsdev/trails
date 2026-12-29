import { TopLevel } from "@blazetrails/ruby-compat/object";
import { VERSION } from "./version.js";
import { Handler } from "./handler.js";
import { Lobster } from "./lobster.js";
import { Server } from "./server.js";
import { Stream } from "./stream.js";
import { Cluster } from "./cluster.js";
import { DSL } from "./dsl.js";
import "./plugin/tmp-restart.js";

export {
  Events,
  LogWriter,
  Plugin,
  PluginLoader,
  PluginRegistry,
  Plugins,
  UnknownPlugin,
} from "./plugin.js";
export type { Launcher } from "./plugin.js";
export { TmpRestart } from "./plugin/tmp-restart.js";
export { VERSION } from "./version.js";
export { Cluster, DSL, Handler, Lobster, Server, Stream };
export type { ClusterOptions } from "./cluster.js";
export type { DSLOptions } from "./dsl.js";
export type { HandlerLike } from "./handler.js";
export type { ServerOptions } from "./server.js";

const Rackup = { name: "Rackup", VERSION, Handler, Lobster, Server, Stream };
TopLevel.Rackup = Rackup;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Rackup?: typeof Rackup;
  }
}
import "./constants.generated.js";
