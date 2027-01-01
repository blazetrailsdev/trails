import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { Dalli, MarshalError } from "../dalli.js";
import { ValueMarshaller } from "./value-marshaller.js";
import type { WriteOptions } from "./value-serializer.js";
import type { ClientOptions } from "../client.js";

type Bytes = Uint8Array;
const encoder = new TextEncoder();

export class StringMarshaller {
  static readonly DEFAULTS = Object.freeze({
    valueMaxBytes: 1024 * 1024,
  });

  readonly valueMaxBytes: number;
  readonly maxResponseBytes: number;

  constructor(clientOptions: ClientOptions) {
    this.valueMaxBytes = Number(
      toI(
        Object.hasOwn(clientOptions, "valueMaxBytes")
          ? clientOptions.valueMaxBytes
          : StringMarshaller.DEFAULTS.valueMaxBytes,
      ),
    );
    this.maxResponseBytes = Number(
      kernelInteger(
        Object.hasOwn(clientOptions, "maxResponseBytes")
          ? clientOptions.maxResponseBytes
          : this.valueMaxBytes,
      ),
    );
    if (!(this.maxResponseBytes > 0))
      throw new ArgumentError("max_response_bytes must be positive");
  }

  store(key: string, value: unknown, _options: WriteOptions | null = null): [Bytes, number] {
    if (!(typeof value === "string" || value instanceof Uint8Array)) {
      throw new MarshalError(
        `Dalli in :raw mode only supports strings, got: ${rbObjClassname(value)}`,
      );
    }

    if (typeof value === "string") value = encoder.encode(value);
    this.errorIfOverMaxValueBytes(key, value as Bytes);
    return [value as Bytes, 0];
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
