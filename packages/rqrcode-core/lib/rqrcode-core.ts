import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RQRCodeCore } from "./namespaces.js";
import * as QRCodeModule from "./qrcode.js";
import { VERSION } from "./version.js";
import "./constants.generated.js";

export * from "./qrcode.js";
export { VERSION, RQRCodeCore };

constSet(TopLevel, "RQRCodeCore", RQRCodeCore);
for (const [name, value] of Object.entries(QRCodeModule)) {
  if (/^[A-Z]/.test(name)) constSet(RQRCodeCore, name, value);
}
constSet(RQRCodeCore, "VERSION", VERSION);
