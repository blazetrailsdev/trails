import type * as QRCodeModule from "./qrcode.js";
import type { VERSION } from "./version.js";

export const RQRCodeCore = { name: "RQRCodeCore" } as { name: string } & typeof QRCodeModule & {
    VERSION: typeof VERSION;
  };
