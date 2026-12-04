import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Strategies } from "../../../lib/strategies.js";
import type { Base } from "../../../lib/strategies/base.js";

export function load(): void {
  Strategies.add("passWithMessage", null, function () {
    rbModDefineMethod(this, "authenticateBang", function (this: Base) {
      const env = this.request().env;
      env["warden.spec.strategies"] ??= [];
      env["warden.spec.strategies"].push("passWithMessage");
      if (this.scope !== "failz") {
        this.successBang("Valid User", "The Success Strategy Has Accepted You");
      }
    });
  });
}
