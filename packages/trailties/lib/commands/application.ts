import "../constants.application.generated.js";
import { Base } from "../command/base.js";
import { AppGenerator, ARGVScrubber } from "../generators/trails/app/app-generator.js";

AppGenerator.isExitOnFailure = () => true;

export class ApplicationCommand extends Base {
  static {
    this.hideCommandBang();

    this.bin = "trails";
    this.methodAdded("help");
    this.methodAdded("perform");
  }

  async help(): Promise<void> {
    await this.perform();
  }

  async perform(...args: string[]): Promise<void> {
    await AppGenerator.start(await new ARGVScrubber(args).prepareBang());
  }
}
