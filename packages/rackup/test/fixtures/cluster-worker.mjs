import { File, Process, env, exit, trap } from "@blazetrails/ruby-compat";
import { Node } from "../../dist/handler/node.js";

const app = async (request) => {
  if (request.PATH_INFO === "/block") for (;;);
  if (request.PATH_INFO === "/trap") trap("TERM", () => {});
  if (request.PATH_INFO === "/slow") {
    await File.writeAsync(env.CLUSTER_WORKER_SLOW, "");
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return [200, { "content-type": "text/plain" }, [String(Process.pid)]];
};
const crashes = env.CLUSTER_WORKER_CRASHES_ONCE;
if (crashes != null && !(await File.isExistAsync(crashes))) {
  await File.writeAsync(crashes, "");
  exit(1);
}
if (env.CLUSTER_WORKER_NEVER_LISTENS === "1") setInterval(() => {}, 1 << 30);
else await Node.run(app, { Port: Number(env.PORT), Host: "127.0.0.1" });
