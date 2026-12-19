import { extend, include } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbAryInitialize } from "@blazetrails/ruby-compat/array";
import { rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Adam7Interlacing } from "./canvas/adam7-interlacing.js";
import { PNGDecoding } from "./canvas/png-decoding.js";
import { PNGEncoding } from "./canvas/png-encoding.js";
import { Resampling } from "./canvas/resampling.js";
import { Color } from "./color.js";
import { Dimension } from "./dimension.js";
import { Point } from "./point.js";
import { ChunkyPNG } from "./namespaces.js";
import { Palette } from "./palette.js";
import type { Image } from "./image.js";

export class Canvas {
  encodingPalette: Palette | null = null;

  declare width: number;

  declare height: number;

  declare pixels: number[];

  constructor(
    width: number,
    height: number,
    initial: number | string | number[] = Color.TRANSPARENT,
  ) {
    this.width = width;
    this.height = height;

    if (Array.isArray(initial)) {
      const pixelCount = width * height;
      if (initial.length !== pixelCount) {
        throw new ArgumentError(
          `The initial array should have ${width}x${height} = ${pixelCount} elements!`,
        );
      }
      this.pixels = initial;
    } else {
      this.pixels = rbAryInitialize(width * height, Color.parse(initial));
    }
  }

  /** @internal */
  initializeCopy(other: Canvas): this {
    this.width = other.width;
    this.height = other.height;
    this.pixels = other.pixels.slice();
    return this;
  }

  static fromCanvas<T extends typeof Canvas>(this: T, canvas: Canvas): InstanceType<T> {
    return new this(canvas.width, canvas.height, canvas.pixels.slice()) as InstanceType<T>;
  }

  dimension(): Dimension {
    return new Dimension(this.width, this.height);
  }

  area(): number {
    return this.pixels.length;
  }

  set(x: number, y: number, color: number | string): number {
    this.assertXyBang(x, y);
    return (this.pixels[y * this.width + x] = Color.parse(color));
  }

  setPixel(x: number, y: number, color: number): number {
    return (this.pixels[y * this.width + x] = color);
  }

  setPixelIfWithinBounds(x: number, y: number, color: number): number | null {
    if (!this.isIncludeXy(x, y)) return null;
    return (this.pixels[y * this.width + x] = color);
  }

  get(x: number, y: number): number {
    this.assertXyBang(x, y);
    return this.pixels[y * this.width + x];
  }

  getPixel(x: number, y: number): number {
    return this.pixels[y * this.width + x];
  }

  row(y: number): number[] {
    this.assertYBang(y);
    return this.pixels.slice(y * this.width, y * this.width + this.width);
  }

  column(x: number): number[] {
    this.assertXBang(x);
    const pixels: number[] = [];
    for (let y = 0; y < this.height; y++) pixels.push(this.getPixel(x, y));
    return pixels;
  }

  replaceRowBang(y: number, vector: number[]): void {
    if (this.assertYBang(y)) this.assertWidthBang(vector.length);
    this.pixels.splice(y * this.width, this.width, ...vector);
  }

  replaceColumnBang(x: number, vector: number[]): void {
    if (this.assertXBang(x)) this.assertHeightBang(vector.length);
    for (let y = 0; y < this.height; y++) {
      this.setPixel(x, y, vector[y]);
    }
  }

  isIncludePoint(...pointLike: unknown[]): boolean {
    return this.dimension().isInclude(Point(...pointLike));
  }

  isInclude(...pointLike: unknown[]): boolean {
    return this.isIncludePoint(...pointLike);
  }

  isIncludeXy(x: number, y: number): boolean {
    return y >= 0 && y < this.height && x >= 0 && x < this.width;
  }

  isIncludeY(y: number): boolean {
    return y >= 0 && y < this.height;
  }

  isIncludeX(x: number): boolean {
    return x >= 0 && x < this.width;
  }

  palette(): Palette {
    return Palette.fromCanvas(this);
  }

  eql(other: unknown): boolean {
    return (
      other instanceof (this.constructor as typeof Canvas) &&
      rbEqual(other.pixels, this.pixels) &&
      other.width === this.width &&
      other.height === this.height
    );
  }

  toImage(): Image {
    return ChunkyPNG.Image.fromCanvas(this);
  }

  inspect(): string {
    let inspected = `<${rbModName(rbObjClass(this))} ${this.width}x${this.height} [`;
    for (let y = 0; y < this.height; y++) {
      inspected +=
        "\n\t[" +
        this.row(y)
          .map((p) => Color.toHex(p))
          .join(" ") +
        "]";
    }
    inspected += "\n]>";
    return inspected;
  }

  /** @internal */
  replaceCanvasBang(newWidth: number, newHeight: number, newPixels: number[]): this {
    if (newPixels.length !== newWidth * newHeight) {
      throw new ArgumentError(`The provided pixel array should have ${newWidth * newHeight} items`);
    }
    this.width = newWidth;
    this.height = newHeight;
    this.pixels = newPixels;
    return this;
  }

  /** @internal */
  assertXBang(x: number): true {
    if (!this.isIncludeX(x)) {
      throw new ChunkyPNG.OutOfBounds(`Column index ${x} out of bounds!`);
    }
    return true;
  }

  /** @internal */
  assertYBang(y: number): true {
    if (!this.isIncludeY(y)) {
      throw new ChunkyPNG.OutOfBounds(`Row index ${y} out of bounds!`);
    }
    return true;
  }

  /** @internal */
  assertXyBang(x: number, y: number): true {
    if (!this.isIncludeXy(x, y)) {
      throw new ChunkyPNG.OutOfBounds(`Coordinates (${x},${y}) out of bounds!`);
    }
    return true;
  }

  /** @internal */
  assertHeightBang(vectorLength: number): true {
    if (this.height !== vectorLength) {
      throw new ChunkyPNG.ExpectationFailed(
        `The length of the vector (${vectorLength}) does not match the canvas height (${this.height})!`,
      );
    }
    return true;
  }

  /** @internal */
  assertWidthBang(vectorLength: number): true {
    if (this.width !== vectorLength) {
      throw new ChunkyPNG.ExpectationFailed(
        `The length of the vector (${vectorLength}) does not match the canvas width (${this.width})!`,
      );
    }
    return true;
  }

  /** @internal */
  assertSizeBang(matrixWidth: number, matrixHeight: number): true {
    if (this.width !== matrixWidth) {
      throw new ChunkyPNG.ExpectationFailed(
        "The width of the matrix does not match the canvas width!",
      );
    }
    if (this.height !== matrixHeight) {
      throw new ChunkyPNG.ExpectationFailed(
        "The height of the matrix does not match the canvas height!",
      );
    }
    return true;
  }
}

include(Canvas, PNGEncoding);
extend(Canvas, PNGDecoding);
extend(Canvas, Adam7Interlacing);
include(Canvas, Resampling);

ChunkyPNG.Canvas = Canvas;
