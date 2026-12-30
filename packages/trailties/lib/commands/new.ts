import "../constants.new.generated.js";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { invoke } from "../command.js";
import { Base } from "../command/base.js";

export class NewCommand extends Base {
  static {
    this.bin = "trails";
    this.noCommands(() => this.methodAdded("help"));
    this.methodAdded("perform");
  }

  async help(..._rest: unknown[]): Promise<void> {
    await invoke("application", ["--help"]);
  }

  perform(..._args: unknown[]): void {
    this.say(
      "Can't initialize a new Trails application within the directory of another, please change to a non-Trails directory first.\n",
    );
    this.say("Type 'trails' for help.");
    exit(1);
  }
}
