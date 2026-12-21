import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./canvas.js";
import * as m1 from "./canvas/adam7-interlacing.js";
import * as m2 from "./canvas/png-decoding.js";
import * as m3 from "./canvas/png-encoding.js";
import * as m4 from "./canvas/resampling.js";
import * as m5 from "./chunk.js";
import * as m6 from "./chunky-png.js";
import * as m7 from "./color.js";
import * as m8 from "./datastream.js";
import * as m9 from "./dimension.js";
import * as m10 from "./image.js";
import * as m11 from "./palette.js";
import * as m12 from "./point.js";

defineConstants([
  [() => m0, "Canvas", "ChunkyPNG::Canvas"],
  [() => m1, "Adam7Interlacing", "ChunkyPNG::Canvas::Adam7Interlacing"],
  [() => m2, "PNGDecoding", "ChunkyPNG::Canvas::PNGDecoding"],
  [() => m3, "PNGEncoding", "ChunkyPNG::Canvas::PNGEncoding"],
  [() => m4, "Resampling", "ChunkyPNG::Canvas::Resampling"],
  [() => m5, "Base", "ChunkyPNG::Chunk::Base"],
  [() => m5, "CompressedText", "ChunkyPNG::Chunk::CompressedText"],
  [() => m5, "End", "ChunkyPNG::Chunk::End"],
  [() => m5, "Generic", "ChunkyPNG::Chunk::Generic"],
  [() => m5, "Header", "ChunkyPNG::Chunk::Header"],
  [() => m5, "ImageData", "ChunkyPNG::Chunk::ImageData"],
  [() => m5, "InternationalText", "ChunkyPNG::Chunk::InternationalText"],
  [() => m5, "Palette", "ChunkyPNG::Chunk::Palette"],
  [() => m5, "Physical", "ChunkyPNG::Chunk::Physical"],
  [() => m5, "Text", "ChunkyPNG::Chunk::Text"],
  [() => m5, "Transparency", "ChunkyPNG::Chunk::Transparency"],
  [() => m7, "Color", "ChunkyPNG::Color"],
  [() => m6, "CRCMismatch", "ChunkyPNG::CRCMismatch"],
  [() => m8, "Datastream", "ChunkyPNG::Datastream"],
  [() => m9, "Dimension", "ChunkyPNG::Dimension"],
  [() => m6, "Exception", "ChunkyPNG::Exception"],
  [() => m6, "ExpectationFailed", "ChunkyPNG::ExpectationFailed"],
  [() => m10, "Image", "ChunkyPNG::Image"],
  [() => m6, "InvalidUTF8", "ChunkyPNG::InvalidUTF8"],
  [() => m6, "NotSupported", "ChunkyPNG::NotSupported"],
  [() => m6, "OutOfBounds", "ChunkyPNG::OutOfBounds"],
  [() => m11, "Palette", "ChunkyPNG::Palette"],
  [() => m12, "Point", "ChunkyPNG::Point"],
  [() => m6, "SignatureMismatch", "ChunkyPNG::SignatureMismatch"],
  [() => m6, "UnitsUnknown", "ChunkyPNG::UnitsUnknown"],
]);
