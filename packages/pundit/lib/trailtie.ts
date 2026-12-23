import "./constants.trailtie.generated.js";
import { Trails } from "@blazetrails/trailties";
import { CodeStatistics } from "@blazetrails/trailties/code-statistics";
import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    if (parseFloat(Trails.RAILS_VERSION.STRING) >= 8.0) {
      this.initializer("pundit.stats_directories", async () => {
        if (await Trails.root()!.join("app/policies").isDirectory()) {
          CodeStatistics.registerDirectory("Policies", "app/policies");
        }

        if (await Trails.root()!.join("test/policies").isDirectory()) {
          CodeStatistics.registerDirectory("Policy tests", "test/policies", {
            testDirectory: true,
          });
        }
      });
    }
  }
}
