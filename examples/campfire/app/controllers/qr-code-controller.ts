import { years } from "@blazetrails/activesupport";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { QRCode } from "@blazetrails/rqrcode";
import { ApplicationController } from "./application-controller.ts";

export class QrCodeController extends ApplicationController {
  static {
    this.allowUnauthenticatedAccess();
  }

  async show(): Promise<void> {
    const url = new TextDecoder().decode(Base64.urlsafeDecode64(this.params.get("id") as string));
    const qrCode = new QRCode(url).asSvg({ viewbox: true, fill: ":white", color: ":black" });

    this.expiresIn(years(1), { public: true });
    await this.render({ plain: qrCode, contentType: "image/svg+xml" });
  }
}
