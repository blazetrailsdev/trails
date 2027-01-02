import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Trails as TopLevelTrails } from "@blazetrails/trailties";

const TrailsTrailtie = (TopLevel.Trails as unknown as typeof TopLevelTrails | undefined)?.Trailtie;
const Trails = (
  TrailsTrailtie === undefined ? { Trailtie: Object } : TopLevel.Trails
) as typeof TopLevelTrails;

export class Trailtie extends Trails.Trailtie {
  static {
    /** @inventedArm if — PERMANENT */
    if (TrailsTrailtie !== undefined) {
      Trails.Trailtie.register(this);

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
