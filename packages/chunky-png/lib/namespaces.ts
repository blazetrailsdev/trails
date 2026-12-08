import type * as Root from "./chunky-png.js";
import type { Canvas } from "./canvas.js";
import type { Color } from "./color.js";
import type { Dimension } from "./dimension.js";
import type { Image } from "./image.js";
import type { Point } from "./point.js";

type RootConstant =
  | "COLOR_GRAYSCALE"
  | "COLOR_TRUECOLOR"
  | "COLOR_INDEXED"
  | "COLOR_GRAYSCALE_ALPHA"
  | "COLOR_TRUECOLOR_ALPHA"
  | "COMPRESSION_DEFAULT"
  | "UNCOMPRESSED_CONTENT"
  | "COMPRESSED_CONTENT"
  | "INTERLACING_NONE"
  | "INTERLACING_ADAM7"
  | "FILTERING_DEFAULT"
  | "FILTER_NONE"
  | "FILTER_SUB"
  | "FILTER_UP"
  | "FILTER_AVERAGE"
  | "FILTER_PAETH"
  | "Exception"
  | "NotSupported"
  | "SignatureMismatch"
  | "CRCMismatch"
  | "InvalidUTF8"
  | "ExpectationFailed"
  | "OutOfBounds"
  | "UnitsUnknown"
  | "EXTRA_BYTE";

export const ChunkyPNG = { name: "ChunkyPNG" } as { name: string } & Pick<
  typeof Root,
  RootConstant
> & {
    Canvas: typeof Canvas;
    Color: typeof Color;
    Dimension: typeof Dimension;
    Image: typeof Image;
    Point: typeof Point;
  };
