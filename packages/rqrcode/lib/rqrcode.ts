import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import "@blazetrails/rqrcode-core";
import type { ANSI } from "./export/ansi.js";
import type { HTML } from "./export/html.js";
import type { PNG } from "./export/png.js";
import type { SVG } from "./export/svg.js";
import * as Export from "./export.js";
import { QRCode } from "./qrcode.js";
import { VERSION } from "./version.js";
import "./constants.generated.js";

declare module "./qrcode/qrcode.js" {
  interface QRCode {
    asAnsi: (typeof ANSI)["asAnsi"];
    asHtml: (typeof HTML)["asHtml"];
    asPng: (typeof PNG)["asPng"];
    asSvg: (typeof SVG)["asSvg"];
  }
}

export const RQRCode = { name: "RQRCode" } as {
  name: string;
  QRCode: typeof QRCode;
  Export: typeof Export & { name: string };
  VERSION: typeof VERSION;
};

export * from "./qrcode.js";
export * from "./export.js";
export { VERSION };

constSet(TopLevel, "RQRCode", RQRCode);
constSet(RQRCode, "QRCode", QRCode);
constSet(RQRCode, "Export", { name: "RQRCode::Export", ...Export });
constSet(RQRCode, "VERSION", VERSION);
