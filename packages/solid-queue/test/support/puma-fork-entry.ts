import { exit, rbForkPayload } from "@blazetrails/ruby-compat";
import { Cluster } from "@blazetrails/rackup";

const { boot, solidQueueMode } = rbForkPayload() as {
  boot: string;
  solidQueueMode: string;
};

await import(boot);
await import("../../lib/puma/plugin/solid-queue.js");

await new Cluster(new URL("./puma-worker.mjs", import.meta.url).pathname, {
  workers: 1,
  plugins: ["solid_queue"],
  solidQueueMode,
}).run();
exit(0);
