import { defineModule, included } from "@blazetrails/activesupport";
import type { ActionController } from "@blazetrails/actionpack";

const VERSIONS = {
  safari: "17.2",
  chrome: "120",
  firefox: "121",
  opera: "104",
  ie: false as const,
};

export const AllowBrowser = defineModule(
  {
    VERSIONS,

    [included](base: typeof ActionController.Base): void {
      base.allowBrowser({
        versions: VERSIONS,
        block: function (this: ActionController.Base) {
          return this.render({ template: "sessions/incompatible-browser" });
        },
      });
    },
  },
  undefined,
  {},
);
