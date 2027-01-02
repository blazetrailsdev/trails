import { env } from "@blazetrails/ruby-compat";

export default function () {
  this.plugin("probe");
  if (env.FORCE_SHUTDOWN_AFTER) this.forceShutdownAfter(env.FORCE_SHUTDOWN_AFTER);
  if (env.FIRST_DATA_TIMEOUT) this.firstDataTimeout(env.FIRST_DATA_TIMEOUT);
}
