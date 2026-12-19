import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./canvas.js";
import * as m1 from "./canvas/adam7-interlacing.js";
import * as m2 from "./canvas/png-encoding.js";
import * as m3 from "./canvas/resampling.js";
import * as m4 from "./chunk.js";
import * as m5 from "./chunky-png.js";
import * as m6 from "./color.js";
import * as m7 from "./datastream.js";
import * as m8 from "./dimension.js";
import * as m9 from "./image.js";
import * as m10 from "./palette.js";
import * as m11 from "./point.js";

defineConstants([
  [() => m0, "Canvas", "ChunkyPNG::Canvas"],
  [() => m1, "Adam7Interlacing", "ChunkyPNG::Canvas::Adam7Interlacing"],
  [() => m2, "PNGEncoding", "ChunkyPNG::Canvas::PNGEncoding"],
  [() => m3, "Resampling", "ChunkyPNG::Canvas::Resampling"],
  [() => m4, "Base", "ChunkyPNG::Chunk::Base"],
  [() => m4, "CompressedText", "ChunkyPNG::Chunk::CompressedText"],
  [() => m4, "End", "ChunkyPNG::Chunk::End"],
  [() => m4, "Generic", "ChunkyPNG::Chunk::Generic"],
  [() => m4, "Header", "ChunkyPNG::Chunk::Header"],
  [() => m4, "ImageData", "ChunkyPNG::Chunk::ImageData"],
  [() => m4, "InternationalText", "ChunkyPNG::Chunk::InternationalText"],
  [() => m4, "Palette", "ChunkyPNG::Chunk::Palette"],
  [() => m4, "Physical", "ChunkyPNG::Chunk::Physical"],
  [() => m4, "Text", "ChunkyPNG::Chunk::Text"],
  [() => m4, "Transparency", "ChunkyPNG::Chunk::Transparency"],
  [() => m6, "Color", "ChunkyPNG::Color"],
  [() => m5, "CRCMismatch", "ChunkyPNG::CRCMismatch"],
  [() => m7, "Datastream", "ChunkyPNG::Datastream"],
  [() => m8, "Dimension", "ChunkyPNG::Dimension"],
  [() => m5, "Exception", "ChunkyPNG::Exception"],
  [() => m5, "ExpectationFailed", "ChunkyPNG::ExpectationFailed"],
  [() => m9, "Image", "ChunkyPNG::Image"],
  [() => m5, "InvalidUTF8", "ChunkyPNG::InvalidUTF8"],
  [() => m5, "NotSupported", "ChunkyPNG::NotSupported"],
  [() => m5, "OutOfBounds", "ChunkyPNG::OutOfBounds"],
  [() => m10, "Palette", "ChunkyPNG::Palette"],
  [() => m11, "Point", "ChunkyPNG::Point"],
  [() => m5, "SignatureMismatch", "ChunkyPNG::SignatureMismatch"],
  [() => m5, "UnitsUnknown", "ChunkyPNG::UnitsUnknown"],
]);
