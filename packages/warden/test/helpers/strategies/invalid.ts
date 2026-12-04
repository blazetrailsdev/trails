import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Strategies } from "../../../lib/strategies.js";

export function load(): void {
  Strategies.add("invalid", null, function () {
    rbModDefineMethod(this, "isValid", function () {
      return false;
    });

    rbModDefineMethod(this, "authenticateBang", function () {});
  });
}
