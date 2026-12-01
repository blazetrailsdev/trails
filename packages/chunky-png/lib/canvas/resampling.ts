import { rbAryInitialize, rbObjDup } from "@blazetrails/ruby-compat";
import type { Canvas } from "../canvas.js";

declare module "../canvas.js" {
  interface Canvas {
    steps: (typeof Resampling)["steps"];
    stepsResidues: (typeof Resampling)["stepsResidues"];
    resampleNearestNeighborBang: (typeof Resampling)["resampleNearestNeighborBang"];
    resampleNearestNeighbor: (typeof Resampling)["resampleNearestNeighbor"];
    resample: (typeof Resampling)["resample"];
    resize: (typeof Resampling)["resize"];
  }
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

  resampleNearestNeighbor<T extends Canvas>(this: T, newWidth: number, newHeight: number): T {
    return rbObjDup(this).resampleNearestNeighborBang(newWidth, newHeight);
  },

  resample<T extends Canvas>(this: T, newWidth: number, newHeight: number): T {
    return this.resampleNearestNeighbor(newWidth, newHeight);
  },

  resize<T extends Canvas>(this: T, newWidth: number, newHeight: number): T {
    return this.resampleNearestNeighbor(newWidth, newHeight);
  },
};
