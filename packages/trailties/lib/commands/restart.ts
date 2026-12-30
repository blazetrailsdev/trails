import "../constants.restart.generated.js";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { applicationRoot } from "../command.js";
import { Base } from "../command/base.js";

export class RestartCommand extends Base {
  static {
    this.desc("restart", "Restart app by touching tmp/restart.txt");
    this.methodAdded("perform");
  }

  /** @missingRailsName join — PERMANENT */
  perform(): void {
    FileUtils.mkdirP(applicationRoot()!.join("tmp").toString());
    FileUtils.touch(applicationRoot()!.join("tmp/restart.txt").toString());
  }
}
