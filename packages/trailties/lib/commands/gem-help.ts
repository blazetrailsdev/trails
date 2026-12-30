import "../constants.gem-help.generated.js";
import { Base } from "../command/base.js";

export class GemHelpCommand extends Base {
  static {
    this.hideCommandBang();

    this.methodAdded("perform");
  }

  async perform(): Promise<void> {
    this.say(await (this.constructor as typeof GemHelpCommand).classUsage());
  }
}
