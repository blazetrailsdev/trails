import { createServer, type RunnableDevEnvironment } from "vite";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import type { Generation, Rack } from "../../../trailties/test/support/isolation/abstract-unit.js";
import "../../../trailties/test/support/isolation/abstract-unit.js";
import { trailsPlugin } from "../../lib/plugin.js";

if (ENV["ISOLATION_TEST"] == null)
  await import("../../../trailties/test/support/isolation/plain-node-subprocess.js");

const harness = TestCase.prototype as TestCase & Generation & Rack;
const app = harness.app;

harness.app = async function (env = "production") {
  const prior = ENV["TRAILS_ENV"];
  const root = await this.appPath();
  const plugin = trailsPlugin({ server: true });
  const server = await createServer({
    configFile: false,
    root,
    plugins: [plugin],
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true },
    appType: "custom",
    logLevel: "warn",
  });
  try {
    setEnv("TRAILS_ENV", env);
    await plugin.api!.load(server, `${root}/config/application.ts`);
    const booted = await app.call(this, env);
    const { runner } = server.environments.ssr as RunnableDevEnvironment;
    if (!runner.evaluatedModules.fileToModulesMap.has(`${root}/config/environment.ts`))
      throw new Error("the application did not boot through the plugin");
    return booted;
  } finally {
    setEnv("TRAILS_ENV", prior);
  }
};
