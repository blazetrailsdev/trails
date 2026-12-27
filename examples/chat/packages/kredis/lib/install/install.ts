import { File } from "@blazetrails/ruby-compat/file";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { AppGenerator } from "@blazetrails/trailties/generators";

/** @noRailsEquivalent PERMANENT */
export default async function (this: AppGenerator): Promise<void> {
  const yamlPath = TopLevel.Trails!.root()!.join("config/redis/shared.ts");
  if (!(await File.isExistAsync(yamlPath.toString()))) {
    this.say("Adding `config/redis/shared.ts`");
    await this.emptyDirectory(yamlPath.dirname().toString());
    await this.copyFile(`${import.meta.dirname}/shared.ts.tt`, yamlPath.toString());
  }
}
