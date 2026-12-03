import type { SafeBuffer } from "@blazetrails/activesupport";
import { Base64 } from "@blazetrails/ruby-compat";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const QrCodeHelper = {
  linkToZoomQrCode(this: ViewHost, url: string, block?: () => unknown): SafeBuffer {
    const id = Base64.urlsafeEncode64(url);
    const qrCodePath = this.qrCodePath as (id: string) => string;

    return this.linkTo(
      qrCodePath(id),
      {
        class: "btn",
        data: {
          lightboxTarget: "image",
          action: "lightbox#open",
          lightboxUrlValue: qrCodePath(id),
        },
      },
      null,
      block,
    );
  },
};
