import { isPresent } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat";
import { Psych as YAML } from "@blazetrails/ruby-compat/psych";
import { Trails } from "@blazetrails/trailties";

export class Purchaser {
  private purchasedBy: Record<string, unknown> | null = null;

  constructor() {
    this.loadConfiguration();
  }

  isRegistered(): boolean {
    return isPresent(this.purchasedBy);
  }

  name(): unknown {
    return this.isRegistered() ? this.purchasedBy!["name"] : null;
  }

  private loadConfiguration(): void {
    const path = Trails.root()!.join("config/purchased_by.yml").toString();
    if (File.isExist(path)) this.purchasedBy = YAML.loadFile(path) as Record<string, unknown>;
  }
}
