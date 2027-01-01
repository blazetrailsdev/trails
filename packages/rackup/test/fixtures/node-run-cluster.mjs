import { atExit, env, FileUtils, File, Process } from "@blazetrails/ruby-compat";
import { Node } from "../../dist/handler/node.js";

const pid = env.PIDFILE ?? null;
if (pid != null) {
  await File.writeAsync(pid, `${Process.pid}`, { mode: "wx" });
  atExit(() => FileUtils.rmF(pid));
}
const config = env.BUSY ? "busy" : env.THREADS ? "rendezvous" : "config";
const puma = env.BUSY ? "busy-worker" : env.THREADS ? "threads-worker" : "one-worker";
await Node.run(async () => [200, {}, ["unused"]], {
  Port: Number(env.PORT),
  Host: "127.0.0.1",
  config: `${import.meta.dirname}/${config}.ts`,
  configFiles: env.NO_CONFIG_FILE ? "-" : [`${import.meta.dirname}/${puma}.mjs`],
  pid,
});
