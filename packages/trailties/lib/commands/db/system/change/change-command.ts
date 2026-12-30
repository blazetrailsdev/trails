import "../../../../constants.db-system-change-change-command.generated.js";
import { Base } from "../../../../command/base.js";
import { ChangeGenerator } from "../../../../generators/trails/db/system/change/change-generator.js";

export class ChangeCommand extends Base {
  static {
    this.classOption("to", { desc: "The database system to switch to." });
    this.desc(
      "change",
      "Change `config/database.yml` and your database gem to the target database",
    );
    this.methodAdded("perform");
  }

  /** @internal */
  private _argv: string[];

  constructor(positionalArgs: string[] = [], optionArgs: string[] = [], ...rest: unknown[]) {
    const argv = [...positionalArgs, ...optionArgs];
    super(positionalArgs, optionArgs, ...(rest as [Record<string, unknown>?]));
    this._argv = argv;
  }

  async perform(..._args: unknown[]): Promise<void> {
    await ChangeGenerator.start(this._argv);
  }
}
