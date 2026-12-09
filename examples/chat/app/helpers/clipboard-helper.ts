import type { SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const ClipboardHelper = {
  buttonToCopyToClipboard(this: ViewHost, url: string, block?: () => unknown): SafeBuffer {
    return this.tag().button(
      {
        class: "btn",
        data: {
          controller: "copy-to-clipboard",
          action: "copy-to-clipboard#copy",
          copyToClipboardSuccessClass: "btn--success",
          copyToClipboardContentValue: url,
        },
      },
      block,
    );
  },
};
