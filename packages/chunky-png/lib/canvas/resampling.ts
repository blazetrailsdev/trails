import { rbAryInitialize } from "@blazetrails/ruby-compat/array";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import type { Canvas } from "../canvas.js";
import { Color } from "../color.js";

declare module "../canvas.js" {
  interface Canvas {
    steps: (typeof Resampling)["steps"];
    stepsResidues: (typeof Resampling)["stepsResidues"];
    resampleNearestNeighborBang: (typeof Resampling)["resampleNearestNeighborBang"];
    resampleNearestNeighbor: (typeof Resampling)["resampleNearestNeighbor"];
    resampleBilinearBang: (typeof Resampling)["resampleBilinearBang"];
    resampleBilinear: (typeof Resampling)["resampleBilinear"];
    resample: (typeof Resampling)["resample"];
    resize: (typeof Resampling)["resize"];
  }
}

function resampleNearestNeighbor<T extends Canvas>(
  this: T,
  newWidth: number,
  newHeight: number,
): T {
  return rbObjDup(this).resampleNearestNeighborBang(newWidth, newHeight);
}

export const Resampling = {
  steps(this: Canvas, width: number, newWidth: number): number[] {
    const [indicies, residues] = this.stepsResidues(width, newWidth);

    for (let i = 1; i <= newWidth; i++) {
      indicies[i - 1] = indicies[i - 1] + Math.floor((residues[i - 1] + 127) / 255);
    }
    return indicies;
  },

  stepsResidues(this: Canvas, width: number, newWidth: number): [number[], number[]] {
    const indicies: number[] = rbAryInitialize<number | null>(newWidth, null) as number[];
    const residues: number[] = rbAryInitialize<number | null>(newWidth, null) as number[];

    const baseStep = Math.floor(width / newWidth);
    const errStep = (width % newWidth) << 1;
    const denominator = newWidth << 1;

    let index = Math.floor((width - newWidth) / denominator);
    let err = (((width - newWidth) % denominator) + denominator) % denominator;

    for (let i = 1; i <= newWidth; i++) {
      indicies[i - 1] = index;
      residues[i - 1] = Math.round((255.0 * err) / denominator);

      index += baseStep;
      err += errStep;
      if (err >= denominator) {
        index += 1;
        err -= denominator;
      }
    }

    return [indicies, residues];
  },

  resampleNearestNeighborBang<T extends Canvas>(this: T, newWidth: number, newHeight: number): T {
    const stepsX = this.steps(this.width, newWidth);
    const stepsY = this.steps(this.height, newHeight);

    const pixels: number[] = rbAryInitialize<number | null>(newWidth * newHeight) as number[];
    let i = 0;
    for (const y of stepsY) {
      for (const x of stepsX) {
        pixels[i] = this.getPixel(x, y);
        i += 1;
      }
    }

    return this.replaceCanvasBang(Math.trunc(newWidth), Math.trunc(newHeight), pixels);
  },

  resampleNearestNeighbor,

  resampleBilinearBang<T extends Canvas>(this: T, newWidth: number, newHeight: number): T {
    const [indexX, interpX] = this.stepsResidues(this.width, newWidth);
    const [indexY, interpY] = this.stepsResidues(this.height, newHeight);

    const pixels: number[] = rbAryInitialize<number | null>(newWidth * newHeight) as number[];
    let i = 0;
    for (let y = 1; y <= newHeight; y++) {
      const y1 = Math.max(indexY[y - 1], 0);
      const y2 = Math.min(indexY[y - 1] + 1, this.height - 1);
      const yResidue = interpY[y - 1];

      for (let x = 1; x <= newWidth; x++) {
        const x1 = Math.max(indexX[x - 1], 0);
        const x2 = Math.min(indexX[x - 1] + 1, this.width - 1);
        const xResidue = interpX[x - 1];

        const pixel11 = this.getPixel(x1, y1);
        const pixel21 = this.getPixel(x2, y1);
        const pixel12 = this.getPixel(x1, y2);
        const pixel22 = this.getPixel(x2, y2);

        const pixelTop = Color.interpolateQuick(pixel21, pixel11, xResidue);
        const pixelBot = Color.interpolateQuick(pixel22, pixel12, xResidue);

        pixels[i] = Color.interpolateQuick(pixelBot, pixelTop, yResidue);
        i += 1;
      }
    }
    return this.replaceCanvasBang(Math.trunc(newWidth), Math.trunc(newHeight), pixels);
  },

  resampleBilinear<T extends Canvas>(this: T, newWidth: number, newHeight: number): T {
    return rbObjDup(this).resampleBilinearBang(newWidth, newHeight);
  },

  resample: resampleNearestNeighbor,

  resize: resampleNearestNeighbor,
};
