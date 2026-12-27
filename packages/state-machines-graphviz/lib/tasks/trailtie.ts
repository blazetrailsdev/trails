import { File } from "@blazetrails/ruby-compat/file";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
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

      this.rakeTasks(async () => {
        await rbFLoad(
          File.join(import.meta.dirname, `state-machines${File.extname(import.meta.filename)}`),
        );
      });
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "StateMachines::Trailtie"]]);
