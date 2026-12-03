import { atExit, exit, FileUtils } from "@blazetrails/ruby-compat";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Cluster } from "../../cluster.js";
import { DSL } from "../../dsl.js";

const { configFiles, pid, rackup } = JSON.parse(ENV["RACKUP_CLUSTER"]!) as {
  configFiles: string[];
  pid?: string | null;
  rackup: { [key: string]: unknown };
};
setEnv("RACKUP_CLUSTER", undefined);
if (pid != null) atExit(() => FileUtils.rmF(pid));
const dsl = new DSL();
for (const f of configFiles) await dsl.loadFrom(f);
await new Cluster(new URL("./cluster-worker.js", import.meta.url).pathname, {
  ...dsl.options,
  configFiles,
  rackup,
}).run();
exit();
