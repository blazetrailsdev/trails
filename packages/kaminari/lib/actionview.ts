import { Base } from "@blazetrails/actionview";
import { include, onLoad } from "@blazetrails/activesupport";
import "./core.js";
import { HelperMethods } from "./helpers/helper-methods.js";
import "./actionview/action-view-extension.js";
import "./actionview/version.js";

onLoad("action_view", () => {
  include(Base, HelperMethods);
});
