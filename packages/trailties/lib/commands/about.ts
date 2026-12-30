import "../constants.about.generated.js";
import { Base } from "../command/base.js";
import { Info } from "../info.js";

export class AboutCommand extends Base {
  static {
    this.desc("about", "List versions of all Trails frameworks and the environment");
    this.methodAdded("perform");
  }

  async perform(): Promise<void> {
    await this.bootApplicationBang();

    this.say(Info);
  }
}
