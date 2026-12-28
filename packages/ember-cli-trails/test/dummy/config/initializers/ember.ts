import { Deploy, EmberCli } from "@blazetrails/ember-cli-trails";
import type { PackageManager } from "@blazetrails/ember-cli-trails/path-set";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

const packageManager = (ENV["PACKAGE_MANAGER"] ?? "npm") as PackageManager;

EmberCli.configure((c) => {
  c.app("my-app", { packageManager });

  c.app("my-app-dev-server", {
    path: "my-app-dev-server",
    packageManager,
    deploy: { test: Deploy.DevServer },
    devServer: { timeout: 120 },
  });
});
