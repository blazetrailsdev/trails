import { defineModule, included } from "@blazetrails/activesupport";
import type { ActionController } from "@blazetrails/actionpack";
import { ApplicationPlatform } from "../../models/application-platform.ts";

type Host = ActionController.Base & { _platform?: ApplicationPlatform };

export const SetPlatform = defineModule(
  {
    [included](base: typeof ActionController.Base): void {
      base.helperMethod("platform");
    },
  },
  undefined,
  {
    /** @internal */
    platform(this: Host): ApplicationPlatform {
      return (this._platform ??= new ApplicationPlatform(this.request.userAgent));
    },
  },
);
