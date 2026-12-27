import { htmlSafe, type SafeBuffer } from "@blazetrails/activesupport";
import { QRCode } from "@blazetrails/rqrcode";
import type { TwoFactorUser } from "../models/two-factor-user.ts";

export const TwoFactorHelper = {
  /** The account's secret, as the QR code that an authenticator app scans. */
  otpQrCode(user: TwoFactorUser): SafeBuffer {
    const uri = user.otpProvisioningUri(user.email, { issuer: "Devise gallery" });
    return htmlSafe(
      new QRCode(uri, { level: "m" }).asSvg({
        usePath: true,
        viewbox: true,
        offset: 44,
        fill: ":white",
        color: ":black",
        svgAttributes: { role: "img", "aria-label": "QR code for your authenticator app" },
      }),
    );
  },
};
