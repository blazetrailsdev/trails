import "./constants.trailtie.generated.js";
import { onLoad } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Trails as TopLevelTrails } from "@blazetrails/trailties";
import type { Trailtie as TrailsTrailtie } from "@blazetrails/trailties/trailtie";
import type {} from "@blazetrails/trailties/trailties/action-mailer";
import { DeliveryMethod, type DeliveryMethodSettings } from "./delivery-method.js";

declare module "@blazetrails/trailties/trailties/action-mailer" {
  interface ActionMailerConfig {
    letterOpenerSettings?: DeliveryMethodSettings;
  }
}

const Trails = TopLevel.Trails as unknown as typeof TopLevelTrails | undefined;
const BaseTrailtie = (Trails?.Trailtie ?? Object) as typeof TrailsTrailtie;

export class Trailtie extends BaseTrailtie {
  static {
    /** @inventedArm if — PERMANENT */
    if (Trails?.Trailtie !== undefined) {
      BaseTrailtie.register(this);

      /** @missingRailsArgs initializer — PERMANENT */
      this.initializer(
        "letter_opener.add_delivery_method",
        { before: "action_mailer.set_configs" },
        () => {
          onLoad(
            "action_mailer",
            function (this: { addDeliveryMethod(symbol: string, klass: unknown): void }) {
              this.addDeliveryMethod("letterOpener", DeliveryMethod);
            },
          );
        },
      );

      this.rakeTasks(async () => {
        await rbFLoad(
          File.join(
            import.meta.dirname,
            "tasks",
            `letter-opener${File.extname(import.meta.filename)}`,
          ),
        );
      });
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "LetterOpener::Trailtie"]]);
