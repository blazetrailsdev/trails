import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Trails as TopLevelTrails } from "@blazetrails/trailties";
import type { Trailtie as TrailsTrailtie } from "@blazetrails/trailties/trailtie";

const Trails = TopLevel.Trails as unknown as typeof TopLevelTrails | undefined;
const BaseTrailtie = (Trails?.Trailtie ?? Object) as typeof TrailsTrailtie;

export class Trailtie extends BaseTrailtie {
  static {
    /** @inventedArm if — PERMANENT */
    if (Trails?.Trailtie !== undefined) {
      BaseTrailtie.register(this);

      if (parseFloat(Trails.RAILS_VERSION.STRING) >= 8.0) {
        this.initializer("pundit.stats_directories", async () => {
          const { CodeStatistics } = await import("@blazetrails/trailties/code-statistics");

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
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "Pundit::Trailtie"]]);
