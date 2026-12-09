import type { SafeBuffer } from "@blazetrails/activesupport";
import { Base64 } from "@blazetrails/ruby-compat";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const QrCodeHelper = {
  linkToZoomQrCode(this: ViewHost, url: string, block?: () => unknown): SafeBuffer {
    const id = Base64.urlsafeEncode64(url);
    return this.linkTo(
      (this.qrCodePath as (id: string) => string)(id),
      {
        class: "btn",
        data: {
          lightboxTarget: "image",
          action: "lightbox#open",
          lightboxUrlValue: (this.qrCodePath as (id: string) => string)(id),
        },
      },
      null,
      block,
    );
  },
};
