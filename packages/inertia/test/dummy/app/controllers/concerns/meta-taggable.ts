import type { ActionController } from "@blazetrails/actionpack";
import { Concern, extend } from "@blazetrails/activesupport";

export const MetaTaggable = {
  setMetaTags(this: ActionController.Base): void {
    this.inertiaMeta()
      .add({
        name: "meta_tag_from_concern",
        content: "This should be overriden by the controller",
        headKey: "meta_tag_from_concern",
      })
      .add({
        name: "unnecessary_tag",
        content: "This tag will be removed",
        headKey: "unnecessary_tag",
      })
      .add({
        name: "please_remove_me",
        content: "no head_key to target!",
      });
  },
};
extend(MetaTaggable, Concern);
Concern.included.call(MetaTaggable, null, function (this: typeof ActionController.Base) {
  this.beforeAction(":setMetaTags", { only: "overrideTagsFromModule" });
});
