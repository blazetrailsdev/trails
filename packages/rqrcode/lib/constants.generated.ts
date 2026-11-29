import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./export/ansi.js";
import * as m1 from "./export/html.js";
import * as m2 from "./export/svg.js";
import * as m3 from "./qrcode/qrcode.js";

defineConstants([
  [() => m0, "ANSI", "RQRCode::Export::ANSI"],
  [() => m1, "HTML", "RQRCode::Export::HTML"],
  [() => m2, "SVG", "RQRCode::Export::SVG"],
  [() => m2, "BaseOutputSVG", "RQRCode::Export::SVG::BaseOutputSVG"],
  [() => m2, "Path", "RQRCode::Export::SVG::Path"],
  [() => m2, "Rect", "RQRCode::Export::SVG::Rect"],
  [() => m3, "QRCode", "RQRCode::QRCode"],
]);
