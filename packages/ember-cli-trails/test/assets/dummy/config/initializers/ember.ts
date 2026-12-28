import { EmberCli } from "@blazetrails/ember-cli-trails";
import type { PackageManager } from "@blazetrails/ember-cli-trails/path-set";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

EmberCli.configure((c) => {
  c.app("my-app", { packageManager: (ENV["PACKAGE_MANAGER"] ?? "npm") as PackageManager });
});
