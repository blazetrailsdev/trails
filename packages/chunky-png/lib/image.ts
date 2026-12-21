import { Canvas } from "./canvas.js";
import type { EncodingConstraints, EncodingPreset } from "./canvas/png-encoding.js";
import { CompressedText, Text } from "./chunk.js";
import { Color } from "./color.js";
import type { Datastream } from "./datastream.js";
import { ChunkyPNG } from "./namespaces.js";

export class Image extends Canvas {
  static readonly METADATA_COMPRESSION_TRESHOLD = 300;

  declare metadata: Record<string, string>;

  constructor(
    width: number,
    height: number,
    bgColor: number | string | number[] = Color.TRANSPARENT,
    metadata: Record<string, string> = {},
  ) {
    super(width, height, bgColor);
    this.metadata = metadata;
  }

  /** @internal */
  override initializeCopy(other: Image): this {
    super.initializeCopy(other);
    this.metadata = other.metadata;
    return this;
  }

  metadataChunks(): (Text | CompressedText)[] {
    return Object.entries(this.metadata).map(([key, value]) => {
      if (value.length >= Image.METADATA_COMPRESSION_TRESHOLD) {
        return new CompressedText(key, value);
      } else {
        return new Text(key, value);
      }
    });
  }

  override toDatastream(constraints: EncodingConstraints | EncodingPreset = {}): Datastream {
    const ds = super.toDatastream(constraints);
    ds.otherChunks = ds.otherChunks.concat(this.metadataChunks());
    return ds;
  }

  static override fromDatastream(ds: Datastream): Image {
    const image = super.fromDatastream(ds) as Image;
    image.metadata = ds.metadata() as Record<string, string>;
    return image;
  }
}

ChunkyPNG.Image = Image;
