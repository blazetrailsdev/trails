import { onLoad, type Extended } from "@blazetrails/activesupport";
import { extend } from "@blazetrails/ruby-compat/include";
import "@blazetrails/orm-adapter/adapters/active-record";
import type { Models } from "../models.js";
import "../models.js";
import { Devise } from "../namespaces.js";

onLoad("active_record", function (this: object) {
  extend(this, Devise.Models!);
});

declare module "@blazetrails/activerecord/base.js" {
  namespace Base {
    const devise: Extended<Models>["devise"];
    const deviseModulesHookBang: Extended<Models>["deviseModulesHookBang"];
  }
}
