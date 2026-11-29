import "../constants.generate.generated.js";
import { rbAryReplace } from "@blazetrails/ruby-compat/array";
import { rbArgv } from "@blazetrails/ruby-compat/process-adapter";
import type { ThorClass } from "@blazetrails/thor";
import { Base } from "../command/base.js";
import { Generators } from "../generators.js";
import { root } from "../command.js";

export class GenerateCommand extends Base {
  static {
    const klass = this as unknown as ThorClass;
    klass.noCommands(() => klass.methodAdded("help"));
    klass.methodAdded("perform");
  }

  async help(): Promise<void> {
    await this.bootApplicationBang();
    await this.loadGenerators();

    await Generators.help((this.constructor as typeof Base).commandName());
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm buildViews — PERMANENT
   */
  async perform(..._args: string[]): Promise<void> {
    const generator = this.args.shift() as string | undefined;
    if (generator == null) return this.help();

    await this.bootApplicationBang();
    await this.loadGenerators();

    rbAryReplace(rbArgv(), this.args as string[]);

    await Generators.invoke(generator, this.args as string[], {
      behavior: "invoke",
      destinationRoot: root()?.toString(),
    });
    const appRoot = root();
    if (appRoot == null) return;
    const { buildViews } = await import("@blazetrails/trails-tsc");
    await buildViews({ cwd: appRoot.toString() });
  }
}
