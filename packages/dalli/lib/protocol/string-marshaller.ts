import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dalli, MarshalError } from "../dalli.js";
import { ValueMarshaller } from "./value-marshaller.js";
import type { RequestOptions } from "./value-serializer.js";

type Bytes = Uint8Array;
const encoder = new TextEncoder();

export class StringMarshaller {
  static readonly DEFAULTS = Object.freeze({
    valueMaxBytes: 1024 * 1024,
  });

  readonly valueMaxBytes: number;
  readonly maxResponseBytes: number;

  constructor(clientOptions: { [key: string]: unknown }) {
    this.valueMaxBytes = Math.trunc(
      Number(
        Object.hasOwn(clientOptions, "valueMaxBytes")
          ? clientOptions.valueMaxBytes
          : StringMarshaller.DEFAULTS.valueMaxBytes,
      ),
    );
    this.maxResponseBytes = Math.trunc(
      Number(
        Object.hasOwn(clientOptions, "maxResponseBytes")
          ? clientOptions.maxResponseBytes
          : this.valueMaxBytes,
      ),
    );
    if (!(this.maxResponseBytes > 0))
      throw new ArgumentError("max_response_bytes must be positive");
  }

  store(key: string, value: unknown, _options: RequestOptions = null): [Bytes, number] {
    if (!(typeof value === "string" || value instanceof Uint8Array)) {
      throw new MarshalError(
        `Dalli in :raw mode only supports strings, got: ${value == null ? "NilClass" : value.constructor.name}`,
      );
    }

    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    this.errorIfOverMaxValueBytes(key, bytes);
    return [bytes, 0];
  }

  retrieve(value: Bytes, _flags: number): Bytes {
    return value;
  }

  serializer(): null {
    return null;
  }

  compressor(): null {
    return null;
  }

  compressionMinSize(): null {
    return null;
  }

  isCompressByDefault(): boolean {
    return false;
  }

  /** @internal */
  private errorIfOverMaxValueBytes(key: string, value: Bytes): void {
    ValueMarshaller.errorIfOverMaxValueBytes(key, value, this.valueMaxBytes);
  }
}

Dalli.Protocol.StringMarshaller = StringMarshaller;
