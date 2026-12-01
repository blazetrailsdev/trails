import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./export/ansi.js";
import * as m1 from "./export/html.js";
import * as m2 from "./export/png.js";
import * as m3 from "./export/svg.js";
import * as m4 from "./qrcode/qrcode.js";

defineConstants([
  [() => m0, "ANSI", "RQRCode::Export::ANSI"],
  [() => m1, "HTML", "RQRCode::Export::HTML"],
  [() => m2, "PNG", "RQRCode::Export::PNG"],
  [() => m3, "SVG", "RQRCode::Export::SVG"],
  [() => m3, "BaseOutputSVG", "RQRCode::Export::SVG::BaseOutputSVG"],
  [() => m3, "Path", "RQRCode::Export::SVG::Path"],
  [() => m3, "Rect", "RQRCode::Export::SVG::Rect"],
  [() => m4, "QRCode", "RQRCode::QRCode"],
]);
