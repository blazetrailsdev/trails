import type { ActionController } from "@blazetrails/actionpack";
import { defineModule } from "@blazetrails/activesupport";
import { Current } from "../../models/current.ts";

export const Authorization = defineModule({}, undefined, {
  /** @internal */
  async ensureCanAdminister(this: ActionController.Base): Promise<void> {
    if (!Current.user!.isCanAdminister()) await this.head(":forbidden");
  },
});
