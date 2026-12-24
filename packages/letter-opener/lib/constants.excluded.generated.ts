import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./letter-opener-web/app/models/letter-opener-web/letter.js";
import * as m1 from "./letter-opener-web/delivery-method.js";
import * as m2 from "./letter-opener-web/engine.js";
import * as m3 from "./letter-opener-web/letter-opener-web.js";

defineConstants([
  [() => m3, "Config", "LetterOpenerWeb::Config"],
  [() => m1, "DeliveryMethod", "LetterOpenerWeb::DeliveryMethod"],
  [() => m2, "Engine", "LetterOpenerWeb::Engine"],
  [() => m0, "Letter", "LetterOpenerWeb::Letter"],
]);
