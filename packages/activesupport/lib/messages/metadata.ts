import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { Duration } from "../duration.js";
import { coder } from "../cache/marshal-coder.js";
import { ActiveSupportJSON } from "../json.js";
import { Encoding } from "../json/encoding.js";
import { onLoad } from "../lazy-load-hooks.js";
import { ActiveSupport } from "../namespaces.js";
import { Time } from "@blazetrails/date";
import { fetch, hasKey, hashAref } from "@blazetrails/ruby-compat/hash";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { rbStrStartWith } from "@blazetrails/ruby-compat/string/sub";
import type { MessageSerializer } from "./codec.js";
import { SERIALIZERS, Thrown } from "./serializer-with-fallback.js";

export interface MetadataOptions {
  expiresAt?: Temporal.Instant | null;
  expiresIn?: number | Duration | null;
  purpose?: unknown;
}

export interface ExpectedMetadataOptions {
  purpose?: unknown;
}

function toS(value: unknown): string {
  return value == null ? "" : String(value);
}

function isPresent(value: unknown): boolean {
  return value != null && value !== false;
}

export abstract class Metadata {
  static useMessageSerializerForMetadata: boolean | null | undefined = null;

  static readonly ENVELOPE_SERIALIZERS: unknown[] = [...SERIALIZERS.values(), coder];

  static readonly TIMESTAMP_SERIALIZERS: unknown[] = [
    fetch(SERIALIZERS, "message_pack"),
    fetch(SERIALIZERS, "message_pack_allow_marshal"),
  ];

  protected abstract readonly serializer: MessageSerializer;
  protected abstract encode(data: string | Uint8Array, options?: { urlSafe?: boolean }): string;
  protected abstract decode(encoded: string | Uint8Array, options?: { urlSafe?: boolean }): Buffer;
  protected abstract serialize(data: unknown): unknown;
  protected abstract deserialize(serialized: string | Uint8Array): unknown;

  protected serializeWithMetadata(data: unknown, metadata: MetadataOptions = {}): unknown {
    const hasMetadata = Object.values(metadata).some(isPresent);

    if (hasMetadata && !this.useMessageSerializerForMetadata()) {
      const dataString = this.serializeToJsonSafeString(data);
      const envelope = this.wrapInMetadataLegacyEnvelope({ message: dataString }, metadata);
      return this.serializeToJson(envelope);
    } else {
      if (hasMetadata) data = this.wrapInMetadataEnvelope({ data }, metadata);
      return this.serialize(data);
    }
  }

  protected deserializeWithMetadata(
    message: string | Uint8Array,
    expectedMetadata: ExpectedMetadataOptions = {},
  ): unknown {
    if (this.dualSerializedMetadataEnvelopeJson(message)) {
      const envelope = this.deserializeFromJson(message);
      const extracted = this.extractFromMetadataEnvelope(envelope, expectedMetadata);
      return this.deserializeFromJsonSafeString(hashAref(extracted, "message") as string);
    } else {
      const deserialized = this.deserialize(message);
      if (this.metadataEnvelope(deserialized)) {
        return hashAref(this.extractFromMetadataEnvelope(deserialized, expectedMetadata), "data");
      } else if (!Object.values(expectedMetadata).some(isPresent)) {
        return deserialized;
      } else {
        throw new Thrown("invalid_message_content", "missing metadata");
      }
    }
  }

  protected useMessageSerializerForMetadata(): boolean | null | undefined {
    return (
      Metadata.useMessageSerializerForMetadata &&
      Metadata.ENVELOPE_SERIALIZERS.includes(this.serializer)
    );
  }

  protected wrapInMetadataEnvelope(
    hash: Record<string, unknown>,
    { expiresAt = null, expiresIn = null, purpose = null }: MetadataOptions = {},
  ): Record<string, unknown> {
    const expiry = this.pickExpiry(expiresAt, expiresIn);
    if (isPresent(expiry)) hash.exp = expiry;
    if (isPresent(purpose)) hash.pur = isSymbol(purpose) ? symbolToS(purpose) : toS(purpose);
    return { _rails: hash };
  }

  protected wrapInMetadataLegacyEnvelope(
    hash: Record<string, unknown>,
    { expiresAt = null, expiresIn = null, purpose = null }: MetadataOptions = {},
  ): Record<string, unknown> {
    const expiry = this.pickExpiry(expiresAt, expiresIn);
    hash.exp = expiry ?? null;
    hash.pur = isSymbol(purpose) ? symbolToS(purpose) : (purpose ?? null);
    return { _rails: hash };
  }

  protected extractFromMetadataEnvelope(
    envelope: unknown,
    { purpose = null }: ExpectedMetadataOptions = {},
  ): object {
    const hash = hashAref(envelope as object, "_rails") as object;

    if (isPresent(hashAref(hash, "exp"))) {
      if (
        Time.now()
          .utc()
          .compare(this.parseExpiry(hashAref(hash, "exp") as string | Time))! >= 0
      ) {
        throw new Thrown("invalid_message_content", "expired");
      }
    }

    const pur = hashAref(hash, "pur");
    if (
      (isSymbol(pur) ? symbolToS(pur) : toS(pur)) !==
      (isSymbol(purpose) ? symbolToS(purpose) : toS(purpose))
    ) {
      throw new Thrown("invalid_message_content", "mismatched purpose");
    }

    return hash;
  }

  protected metadataEnvelope(object: unknown): boolean {
    return typeof object === "object" && object !== null && hasKey(object, "_rails");
  }

  protected dualSerializedMetadataEnvelopeJson(string: string | Uint8Array): boolean {
    return rbStrStartWith(string, '{"_rails":{"message":');
  }

  protected pickExpiry(
    expiresAt: Temporal.Instant | null | undefined,
    expiresIn: number | Duration | null | undefined,
  ): Time | string | undefined {
    let expiry: Time | undefined;
    if (isPresent(expiresAt)) {
      expiry = Time.at(new Rational(expiresAt!.epochNanoseconds, 1_000_000_000n)).utc();
    } else if (isPresent(expiresIn)) {
      expiry = Time.now().utc().advance({ seconds: expiresIn! });
    }

    if (!Metadata.TIMESTAMP_SERIALIZERS.includes(this.serializer)) {
      return expiry?.xmlschema(3);
    }

    return expiry;
  }

  protected parseExpiry(expiresAt: string | Time): Time {
    if (typeof expiresAt !== "string") {
      return expiresAt;
    } else if (Encoding.useStandardJsonTimeFormat) {
      return Time.iso8601(expiresAt);
    } else {
      return Time.parse(expiresAt);
    }
  }

  protected serializeToJson(data: unknown): string {
    return ActiveSupportJSON.encode(data);
  }

  protected deserializeFromJson(serialized: string | Uint8Array): unknown {
    try {
      return ActiveSupportJSON.decode(serialized);
    } catch (error) {
      throw new Thrown("invalid_message_format", error);
    }
  }

  protected serializeToJsonSafeString(data: unknown): string {
    return this.encode(this.serialize(data) as string | Uint8Array, { urlSafe: false });
  }

  protected deserializeFromJsonSafeString(string: string): unknown {
    return this.deserialize(this.decode(string, { urlSafe: false }));
  }
}

onLoad("message_pack", () => {
  Metadata.ENVELOPE_SERIALIZERS.push(ActiveSupport.MessagePack);
  Metadata.TIMESTAMP_SERIALIZERS.push(ActiveSupport.MessagePack);
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Metadata, null, "ActiveSupport::Messages::Metadata"]]);
