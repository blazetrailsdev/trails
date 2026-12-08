import { onLoad } from "@blazetrails/activesupport";
import { extend } from "@blazetrails/ruby-compat/include";
import "@blazetrails/orm-adapter/adapters/active-record";
import "../models.js";
import { Devise } from "../namespaces.js";

onLoad("active_record", function (this: object) {
  extend(this, Devise.Models!);
});
