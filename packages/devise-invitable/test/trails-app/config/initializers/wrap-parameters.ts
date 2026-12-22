import type { ActionController } from "@blazetrails/actionpack";
import type { Base } from "@blazetrails/activerecord";
import { onLoad } from "@blazetrails/activesupport";

onLoad("action_controller", function (this: typeof ActionController.Base) {
  this.wrapParameters({ format: ["json"] });
});

onLoad("active_record", function (this: typeof Base) {
  this.includeRootInJson = false;
});
