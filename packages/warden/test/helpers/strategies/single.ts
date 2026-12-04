import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Strategies } from "../../../lib/strategies.js";
import type { Base } from "../../../lib/strategies/base.js";

export function load(): void {
  Strategies.add("single", null, function () {
    rbModDefineMethod(this, "authenticateBang", function (this: Base) {
      const env = this.request().env;
      env["warden.spec.strategies"] ??= [];
      env["warden.spec.strategies"].push("single");
      this.successBang("Valid User");
    });

    rbModDefineMethod(this, "isStore", function () {
      return false;
    });
  });
}
