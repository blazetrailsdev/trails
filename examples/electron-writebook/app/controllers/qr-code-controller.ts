import { years } from "@blazetrails/activesupport";
import { QRCode } from "@blazetrails/rqrcode";
import { QrCodeLink } from "../models/qr-code-link.ts";
import { ApplicationController } from "./application-controller.ts";

export class QrCodeController extends ApplicationController {
  static {
    this.allowUnauthenticatedAccess();
  }

  async show(): Promise<void> {
    const qrCodeLink = QrCodeLink.fromSigned(this.params.get("id") as string);
    const svg = new QRCode(qrCodeLink.url).asSvg({
      viewbox: true,
      fill: ":white",
      color: ":black",
    });

    this.expiresIn(years(1), { public: true });
    await this.render({ plain: svg, contentType: "image/svg+xml" });
  }
}
