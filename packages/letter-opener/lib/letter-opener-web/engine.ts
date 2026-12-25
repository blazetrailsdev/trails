import { onLoad } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import "@blazetrails/trailties/trails";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import "../letter-opener.js";
import "../trailtie.js";
import { DeliveryMethod } from "./delivery-method.js";
import { LetterOpenerWeb } from "./letter-opener-web.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.isolateNamespace(LetterOpenerWeb);

    /** @inventedArm add — PERMANENT */
    this.config.paths().add("config/routes.ts", {
      with: File.join(import.meta.dirname, "config", `routes${File.extname(import.meta.filename)}`),
    });

    this.initializer("letter_opener_web.add_delivery_method", () => {
      onLoad(
        "action_mailer",
        function (this: {
          addDeliveryMethod(symbol: string, klass: unknown, defaultOptions: object): void;
        }) {
          this.addDeliveryMethod("letterOpenerWeb", DeliveryMethod, {
            location: LetterOpenerWeb.config().lettersLocation,
          });
        },
      );
    });
  }
}
