import { InertiaRails } from "@blazetrails/inertia";

InertiaRails.configure((config) => {
  config.alwaysIncludeErrorsHash = false;
  config.devtools.authorize = () => true;
  config.devtools.baseController = "ApplicationController";
});
