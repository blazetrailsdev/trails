import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { defineAccessorHalf, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Responder as ActionControllerResponder } from "@blazetrails/responders";
import { Devise } from "../namespaces.js";

export class Responder extends ActionControllerResponder {
  static {
    if (rbObjRespondTo(this, "errorStatus=") && rbObjRespondTo(this, "redirectStatus=")) {
      this.errorStatus = ":ok";
      this.redirectStatus = ":found";
    } else {
      defineAccessorHalf(this, "errorStatus", { get: () => ":ok" });

      defineAccessorHalf(this, "redirectStatus", { get: () => ":found" });

      defineAccessorHalf(this, "errorStatus", {
        set: () => {
          warn(
            "[DEVISE] Setting the error status on the Devise responder has no effect with this " +
              "version of `responders`, please make sure you're using a newer version. Check the changelog for more info.",
          );
        },
      });

      defineAccessorHalf(this, "redirectStatus", {
        set: () => {
          warn(
            "[DEVISE] Setting the redirect status on the Devise responder has no effect with this " +
              "version of `responders`, please make sure you're using a newer version. Check the changelog for more info.",
          );
        },
      });
    }
  }
}

Devise.Controllers.Responder = Responder;
