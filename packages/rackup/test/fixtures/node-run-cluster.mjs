import { atExit, env, FileUtils, File, Process } from "@blazetrails/ruby-compat";
import { Node } from "../../dist/handler/node.js";

const pid = env.PIDFILE ?? null;
if (pid != null) {
  await File.writeAsync(pid, `${Process.pid}`, { mode: "wx" });
  atExit(() => FileUtils.rmF(pid));
}
await Node.run(async () => [200, {}, ["unused"]], {
  Port: Number(env.PORT),
  Host: "127.0.0.1",
  config: `${import.meta.dirname}/${env.BUSY ? "busy" : "config"}.ts`,
  configFiles: env.NO_CONFIG_FILE
    ? "-"
    : [`${import.meta.dirname}/${env.BUSY ? "busy-worker" : "one-worker"}.mjs`],
  pid,
});
