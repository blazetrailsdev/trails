import { File } from "@blazetrails/ruby-compat/file";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";

setEnv(
  "BUNDLE_GEMFILE",
  env.BUNDLE_GEMFILE ?? File.expandPath("../package.json", import.meta.dirname),
);
