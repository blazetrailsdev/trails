import { htmlSafe, type SafeBuffer } from "@blazetrails/activesupport";
import { Current } from "../models/current.ts";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const ApplicationHelper = {
  hideFromUserStyleTag(this: ViewHost): SafeBuffer {
    return this.tag().style(
      htmlSafe(`[data-hide-from-user-id="${Current.user!.id}"] {
  display: none!important;
}
`),
    );
  },

  async customStylesTag(this: ViewHost): Promise<SafeBuffer | undefined> {
    const customStyles = (await Current.account())?.custom_styles;
    if (customStyles) {
      return this.tag().style(htmlSafe(String(customStyles)), { data: { turboTrack: "reload" } });
    }
  },
};
