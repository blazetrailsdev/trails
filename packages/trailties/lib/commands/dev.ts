import "../constants.dev.generated.js";
import { Base } from "../command/base.js";
import { DevCaching } from "../dev-caching.js";

export class DevCommand extends Base {
  static {
    this.desc("cache", "Toggle Action Controller development mode caching on/off");
    this.methodAdded("cache");
  }

  cache(): void {
    DevCaching.enableByFile();
  }
}
