import type { Canvas } from "../canvas.js";
import { ChunkyPNG } from "../namespaces.js";

declare module "../canvas.js" {
  namespace Canvas {
    let adam7MultiplierOffset: (typeof Adam7Interlacing)["adam7MultiplierOffset"];
    let adam7PassSize: (typeof Adam7Interlacing)["adam7PassSize"];
    let adam7PassSizes: (typeof Adam7Interlacing)["adam7PassSizes"];
    let adam7MergePass: (typeof Adam7Interlacing)["adam7MergePass"];
    let adam7ExtractPass: (typeof Adam7Interlacing)["adam7ExtractPass"];
  }
}

export const Adam7Interlacing = {
  adam7MultiplierOffset(pass: number): [number, number, number, number] {
    return [
      3 - (pass >> 1),
      (pass & 1) === 0 ? 0 : 8 >> ((pass + 1) >> 1),
      pass === 0 ? 3 : 3 - ((pass - 1) >> 1),
      pass === 0 || (pass & 1) === 1 ? 0 : 8 >> (pass >> 1),
    ];
  },

  adam7PassSize(pass: number, originalWidth: number, originalHeight: number): [number, number] {
    const [xShift, xOffset, yShift, yOffset] = Adam7Interlacing.adam7MultiplierOffset(pass);
    return [
      (originalWidth - xOffset + (1 << xShift) - 1) >> xShift,
      (originalHeight - yOffset + (1 << yShift) - 1) >> yShift,
    ];
  },

  adam7PassSizes(originalWidth: number, originalHeight: number): [number, number][] {
    return [0, 1, 2, 3, 4, 5, 6].map((pass) =>
      Adam7Interlacing.adam7PassSize(pass, originalWidth, originalHeight),
    );
  },

  adam7MergePass(pass: number, canvas: Canvas, subcanvas: Canvas): void {
    const [xShift, xOffset, yShift, yOffset] = Adam7Interlacing.adam7MultiplierOffset(pass);
    for (let y = 0; y < subcanvas.height; y++) {
      for (let x = 0; x < subcanvas.width; x++) {
        const newX = (x << xShift) | xOffset;
        const newY = (y << yShift) | yOffset;
        canvas.set(newX, newY, subcanvas.get(x, y));
      }
    }
  },

  adam7ExtractPass(pass: number, canvas: Canvas): Canvas {
    const [xShift, xOffset, yShift, yOffset] = Adam7Interlacing.adam7MultiplierOffset(pass);
    const smPixels: number[] = [];

    for (let y = yOffset; y <= canvas.height - 1; y += 1 << yShift) {
      for (let x = xOffset; x <= canvas.width - 1; x += 1 << xShift) {
        smPixels.push(canvas.get(x, y));
      }
    }

    const [w, h] = Adam7Interlacing.adam7PassSize(pass, canvas.width, canvas.height);
    return new ChunkyPNG.Canvas(w, h, smPixels);
  },
};
