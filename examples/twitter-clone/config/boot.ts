import { env, File, setEnv } from "@blazetrails/ruby-compat";

setEnv(
  "BUNDLE_GEMFILE",
  env.BUNDLE_GEMFILE ?? File.expandPath("../package.json", import.meta.dirname),
);
