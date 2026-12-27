import type { ActionController } from "@blazetrails/actionpack";
import { Current } from "../../models/current.ts";

export const Authorization = {
  /** @internal */
  async ensureCanAdminister(this: ActionController.Base): Promise<void> {
    if (!Current.user!.isCanAdminister()) await this.head(":forbidden");
  },
};
