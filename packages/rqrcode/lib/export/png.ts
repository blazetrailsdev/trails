import { include } from "@blazetrails/activesupport";
import { ChunkyPNG, COLOR_GRAYSCALE } from "@blazetrails/chunky-png";
import type { Canvas } from "@blazetrails/chunky-png";
import { QRCode } from "../qrcode/qrcode.js";

type ColorArg = number | string | number[];

export interface PngOptions {
  bitDepth?: number;
  borderModules?: number;
  colorMode?: number;
  color?: ColorArg;
  file?: string | false | null;
  fill?: ColorArg;
  modulePxSize?: number;
  resizeExactlyTo?: number | false;
  resizeGteTo?: number | false;
  size?: number | null;
  interlace?: boolean;
  compression?: number;
}

export const PNG = {
  asPng(this: QRCode, options: PngOptions = {}): Canvas {
    const defaultImgOptions = {
      bitDepth: 1,
      borderModules: 4,
      colorMode: COLOR_GRAYSCALE,
      color: "black",
      file: false,
      fill: "white",
      modulePxSize: 6,
      resizeExactlyTo: false,
      resizeGteTo: false,
      size: 120,
    };

    const googleis = Object.keys(options).length === 0 || options.size != null;
    const opts = { ...defaultImgOptions, ...options } as Required<PngOptions>;
    const fill = ChunkyPNG.Color(...(Array.isArray(opts.fill) ? opts.fill : [opts.fill]));
    const color = ChunkyPNG.Color(...(Array.isArray(opts.color) ? opts.color : [opts.color]));
    const outputFile = opts.file;
    let modulePxSize: number;
    let borderPx: number;
    let png: Canvas;
    let resizeTo: number | false = false;

    if (googleis) {
      const totalImageSize = opts.size!;
      const borderModules = opts.borderModules;

      modulePxSize = Math.floor(totalImageSize / (this.qrcode.moduleCount + 2 * borderModules));

      const imgSize = modulePxSize * this.qrcode.moduleCount;

      const remaining = totalImageSize - imgSize;
      borderPx = Math.floor(remaining / 2.0);

      png = new ChunkyPNG.Image(totalImageSize, totalImageSize, fill);
    } else {
      const border = opts.borderModules;
      const totalBorder = border * 2;
      modulePxSize =
        opts.resizeGteTo != null && opts.resizeGteTo !== false
          ? Math.ceil(opts.resizeGteTo / (this.qrcode.moduleCount + totalBorder))
          : opts.modulePxSize;
      borderPx = border * modulePxSize;
      const totalBorderPx = borderPx * 2;
      resizeTo = opts.resizeExactlyTo;

      const imgSize = modulePxSize * this.qrcode.moduleCount;
      const totalImgSize = imgSize + totalBorderPx;

      png = new ChunkyPNG.Image(totalImgSize, totalImgSize, fill);
    }

    for (let x = 0; x < this.qrcode.modules.length; x++) {
      for (let y = 0; y < this.qrcode.modules.length; y++) {
        if (this.qrcode.isChecked(x, y)) {
          for (let i = 0; i < modulePxSize; i++) {
            for (let j = 0; j < modulePxSize; j++) {
              png.set(y * modulePxSize + borderPx + j, x * modulePxSize + borderPx + i, color);
            }
          }
        }
      }
    }

    if (!googleis && resizeTo !== false) {
      png = png.resize(resizeTo, resizeTo);
    }

    if (outputFile != null && outputFile !== false) {
      const constraints: Record<string, unknown> = {
        colorMode: opts.colorMode,
        bitDepth: opts.bitDepth,
      };
      if (Object.hasOwn(opts, "interlace")) constraints.interlace = opts.interlace;
      if (Object.hasOwn(opts, "compression")) constraints.compression = opts.compression;
      png.save(outputFile, constraints);
    }

    return png;
  },
};

include(QRCode, PNG);
