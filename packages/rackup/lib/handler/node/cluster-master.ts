import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Cluster } from "../../cluster.js";
import { DSL } from "../../dsl.js";

const { configFiles, rackup } = JSON.parse(ENV["RACKUP_CLUSTER"]!) as {
  configFiles: string[];
  rackup: { [key: string]: unknown };
};
setEnv("RACKUP_CLUSTER", undefined);
const dsl = new DSL();
for (const f of configFiles) await dsl.loadFrom(f);
await new Cluster(new URL("./cluster-worker.js", import.meta.url).pathname, {
  ...dsl.options,
  configFiles,
  rackup,
}).run();
exit();
