import type { Bytes } from "@blazetrails/ruby-compat/fs-adapter";
import { b } from "@blazetrails/ruby-compat/string/b";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Metadata } from "./metadata.js";
import { classAttribute } from "../class-attribute.js";
import { SerializerWithFallback, Thrown, type Format } from "./serializer-with-fallback.js";

/** @noRailsEquivalent PERMANENT */
export interface MessageSerializer {
  dump(value: unknown): unknown;
  load(dumped: string | Uint8Array): unknown;
}

export interface CodecOptions {
  serializer?: Format | MessageSerializer;
  urlSafe?: boolean;
  forceLegacyMetadataSerializer?: boolean;
}

export class Codec extends Metadata {
  declare static defaultSerializer: Format | MessageSerializer;

  static {
    classAttribute.call(this, "defaultSerializer", {
      default: "marshal",
      instanceAccessor: false,
      instancePredicate: false,
    });
  }

  protected override readonly serializer: MessageSerializer;
  protected readonly urlSafe: boolean;
  protected readonly forceLegacyMetadataSerializer: boolean;

  constructor(options: CodecOptions = {}) {
    super();
    const ctor = this.constructor as typeof Codec;
    const serializer = options.serializer ?? ctor.defaultSerializer;
    this.serializer =
      typeof serializer === "string" ? SerializerWithFallback.get(serializer) : serializer;
    this.urlSafe = options.urlSafe ?? false;
    this.forceLegacyMetadataSerializer = options.forceLegacyMetadataSerializer ?? false;
  }

  protected override encode(
    data: string | Bytes,
    { urlSafe = this.urlSafe }: { urlSafe?: boolean } = {},
  ): string {
    if (typeof data === "string") data = b(data);
    return urlSafe ? Base64.urlsafeEncode64(data, { padding: false }) : Base64.strictEncode64(data);
  }

  protected override decode(
    encoded: string | Uint8Array,
    { urlSafe = this.urlSafe }: { urlSafe?: boolean } = {},
  ): Buffer {
    try {
      if (typeof encoded !== "string") encoded = new TextDecoder().decode(encoded);
      return Buffer.from(
        urlSafe ? Base64.urlsafeDecode64(encoded) : Base64.strictDecode64(encoded),
      );
    } catch (error) {
      throw new Thrown("invalid_message_format", error);
    }
  }

  protected override serialize(data: unknown): unknown {
    return this.serializer.dump(data);
  }

  protected override deserialize(serialized: string | Uint8Array): unknown {
    try {
      return this.serializer.load(serialized);
    } catch (error) {
      throw new Thrown("invalid_message_serialization", error);
    }
  }

  protected catchAndIgnore<T>(throwable: string, block: () => T): T | null {
    try {
      return block();
    } catch (error) {
      if (error instanceof Thrown && error.tag === throwable) return null;
      throw error;
    }
  }

  protected catchAndRaise<T>(
    throwable: string,
    options: { as?: new (message: string) => Error },
    block: () => T,
  ): T {
    try {
      return block();
    } catch (error) {
      if (error instanceof Thrown && error.tag === throwable) {
        const thrown = error.value;
        throw options.as
          ? new options.as(thrown instanceof Error ? thrown.message : String(thrown))
          : thrown;
      }
      throw error;
    }
  }

  protected override useMessageSerializerForMetadata(): boolean | null | undefined {
    return !this.forceLegacyMetadataSerializer && super.useMessageSerializerForMetadata();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Codec, null, "ActiveSupport::Messages::Codec"]]);
