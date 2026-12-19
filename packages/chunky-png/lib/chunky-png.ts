import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { ChunkyPNG } from "./namespaces.js";
import { VERSION } from "./version.js";

export const COLOR_GRAYSCALE = 0;

export const COLOR_TRUECOLOR = 2;

export const COLOR_INDEXED = 3;

export const COLOR_GRAYSCALE_ALPHA = 4;

export const COLOR_TRUECOLOR_ALPHA = 6;

export const COMPRESSION_DEFAULT = 0;

export const UNCOMPRESSED_CONTENT = 0;

export const COMPRESSED_CONTENT = 1;

export const INTERLACING_NONE = 0;

export const INTERLACING_ADAM7 = 1;

export const FILTERING_DEFAULT = 0;

export const FILTER_NONE = 0;

export const FILTER_SUB = 1;

export const FILTER_UP = 2;

export const FILTER_AVERAGE = 3;

export const FILTER_PAETH = 4;

export class Exception extends StandardError {}

export class NotSupported extends Exception {}

export class SignatureMismatch extends Exception {}

export class CRCMismatch extends Exception {}

export class InvalidUTF8 extends Exception {}

export class ExpectationFailed extends Exception {}

export class OutOfBounds extends ExpectationFailed {}

export class UnitsUnknown extends Exception {}

export const EXTRA_BYTE = new Uint8Array([0]);

export { ChunkyPNG, VERSION };

export { Canvas } from "./canvas.js";
export { Adam7Interlacing } from "./canvas/adam7-interlacing.js";
export { PNGDecoding } from "./canvas/png-decoding.js";
export { PNGEncoding } from "./canvas/png-encoding.js";
export type { EncodingConstraints, EncodingPreset } from "./canvas/png-encoding.js";
export { Resampling } from "./canvas/resampling.js";
export * as Chunk from "./chunk.js";
export { Color } from "./color.js";
export { Datastream } from "./datastream.js";
export { Dimension } from "./dimension.js";
export { Image } from "./image.js";
export { Palette } from "./palette.js";
export { Point } from "./point.js";

import * as ChunkModule from "./chunk.js";
import { Canvas } from "./canvas.js";
import { Adam7Interlacing } from "./canvas/adam7-interlacing.js";
import { PNGDecoding } from "./canvas/png-decoding.js";
import { PNGEncoding } from "./canvas/png-encoding.js";
import { Resampling } from "./canvas/resampling.js";
import { Color } from "./color.js";
import { Datastream } from "./datastream.js";
import { Dimension } from "./dimension.js";
import { Image } from "./image.js";
import { Palette } from "./palette.js";
import { Point } from "./point.js";
import "./constants.generated.js";

constSet(TopLevel, "ChunkyPNG", ChunkyPNG);
for (const [id, value] of Object.entries({
  COLOR_GRAYSCALE,
  COLOR_TRUECOLOR,
  COLOR_INDEXED,
  COLOR_GRAYSCALE_ALPHA,
  COLOR_TRUECOLOR_ALPHA,
  COMPRESSION_DEFAULT,
  UNCOMPRESSED_CONTENT,
  COMPRESSED_CONTENT,
  INTERLACING_NONE,
  INTERLACING_ADAM7,
  FILTERING_DEFAULT,
  FILTER_NONE,
  FILTER_SUB,
  FILTER_UP,
  FILTER_AVERAGE,
  FILTER_PAETH,
  Exception,
  NotSupported,
  SignatureMismatch,
  CRCMismatch,
  InvalidUTF8,
  ExpectationFailed,
  OutOfBounds,
  UnitsUnknown,
  EXTRA_BYTE,
})) {
  constSet(ChunkyPNG, id, value);
}
constSet(ChunkyPNG, "Canvas", Canvas);
constSet(Canvas, "PNGEncoding", PNGEncoding);
constSet(Canvas, "PNGDecoding", PNGDecoding);
constSet(Canvas, "Adam7Interlacing", Adam7Interlacing);
constSet(Canvas, "Resampling", Resampling);
constSet(ChunkyPNG, "Image", Image);
constSet(ChunkyPNG, "Color", Color);
constSet(ChunkyPNG, "Datastream", Datastream);
constSet(ChunkyPNG, "Palette", Palette);
constSet(ChunkyPNG, "Point", Point);
constSet(ChunkyPNG, "Dimension", Dimension);
constSet(ChunkyPNG, "Chunk", { name: "ChunkyPNG::Chunk", ...ChunkModule });
constSet(ChunkyPNG, "VERSION", VERSION);
