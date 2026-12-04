import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Strategies } from "../../../lib/strategies.js";
import type { Base } from "../../../lib/strategies/base.js";

export function load(): void {
  Strategies.add("password", null, function () {
    rbModDefineMethod(this, "authenticateBang", function (this: Base) {
      const env = this.request().env;
      env["warden.spec.strategies"] ??= [];
      env["warden.spec.strategies"].push("password");
      if (this.params()["password"] != null || this.params()["username"] != null) {
        if (this.params()["password"] === "sekrit" && this.params()["username"] === "fred") {
          this.successBang("Authenticated User");
        } else {
          this.failBang("Username or password is incorrect");
        }
      } else {
        this.pass();
      }
    });
  });
}
