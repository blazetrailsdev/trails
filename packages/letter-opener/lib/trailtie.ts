import "./constants.trailtie.generated.js";
import { onLoad } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";
import { DeliveryMethod } from "./delivery-method.js";

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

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
