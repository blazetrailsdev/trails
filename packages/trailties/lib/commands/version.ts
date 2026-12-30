import "../constants.version.generated.js";
import { Base } from "../command/base.js";
import { invoke } from "../command.js";

export class VersionCommand extends Base {
  static {
    this.desc("version", "Show the Trails version");
    this.methodAdded("perform");
  }

  async perform(): Promise<void> {
    await invoke("application", ["--version"]);
  }
}
