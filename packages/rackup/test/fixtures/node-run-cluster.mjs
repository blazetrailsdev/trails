import { env } from "@blazetrails/ruby-compat";
import { Node } from "../../dist/handler/node.js";

await Node.run(async () => [200, {}, ["unused"]], {
  Port: Number(env.PORT),
  Host: "127.0.0.1",
  config: `${import.meta.dirname}/config.ts`,
  configFiles: [`${import.meta.dirname}/one-worker.mjs`],
});
