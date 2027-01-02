import { env } from "@blazetrails/ruby-compat";
import { Node } from "../../dist/handler/node.js";
import { Plugin } from "../../dist/plugin.js";

class ProbePlugin extends Plugin {
  start(launcher) {
    launcher.events.afterStopped(() => launcher.logWriter.log("after_stopped"));
    ProbePlugin.launcher = launcher;
  }
}
Plugin.create("probe", ProbePlugin);

await Node.run(
  async (rackEnv) => {
    if (rackEnv.PATH_INFO === "/restart") {
      setTimeout(() => ProbePlugin.launcher.restart(), 0);
      return [200, {}, ["restarting"]];
    }
    if (rackEnv.PATH_INFO === "/partial") {
      const partial = async (io) => {
        io.write("streaming");
        await new Promise(() => {});
      };
      return [200, { "rack.hijack": partial }, []];
    }
    if (rackEnv.PATH_INFO === "/plain") return [200, {}, ["plain"]];
    if (rackEnv.PATH_INFO === "/slow") {
      ProbePlugin.launcher.logWriter.log("slow");
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return [200, {}, ["finished"]];
    }
    if (rackEnv.PATH_INFO === "/never") {
      ProbePlugin.launcher.logWriter.log("never");
      await new Promise(() => {});
    }
    if (rackEnv.PATH_INFO === "/late") {
      ProbePlugin.launcher.logWriter.log("late");
      await new Promise((resolve) => setTimeout(resolve, 500));
      setInterval(() => {}, 1000);
      await rackEnv["rack.hijack"]();
      await new Promise(() => {});
    }
    const io = await rackEnv["rack.hijack"]();
    io.write("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: probe\r\n\r\n");
    return [-1, {}, []];
  },
  {
    Port: Number(env.PORT),
    Host: "127.0.0.1",
    configFiles: [`${import.meta.dirname}/probe-plugin.mjs`],
  },
);
