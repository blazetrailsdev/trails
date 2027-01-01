import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { ValueOverMaxSize, Dalli } from "../dalli.js";
import { ValueCompressor } from "./value-compressor.js";
import { ValueSerializer, type WriteOptions } from "./value-serializer.js";
import type { ClientOptions } from "../client.js";

type Bytes = Uint8Array;
const encoder = new TextEncoder();

export class ValueMarshaller {
  static readonly DEFAULTS = Object.freeze({
    valueMaxBytes: 1024 * 1024,
  });

  static readonly OPTIONS = Object.freeze(Object.keys(ValueMarshaller.DEFAULTS));

  static readonly ITEM_OVERHEAD_BYTES = 63;

  static errorIfOverMaxValueBytes(key: string, value: Bytes, valueMaxBytes: number): void {
    const keyBytes = encoder.encode(key).length;
    const itemBytes = value.length + keyBytes + ValueMarshaller.ITEM_OVERHEAD_BYTES;
    if (itemBytes <= valueMaxBytes) return;

    const message =
      `Value for ${key} over max size: ${valueMaxBytes} <= ${itemBytes} ` +
      `(${value.length} value bytes + ${keyBytes} key bytes + ${ValueMarshaller.ITEM_OVERHEAD_BYTES} item overhead)`;
    throw new ValueOverMaxSize(message);
  }

  /** @internal */
  private _valueSerializer: ValueSerializer;
  /** @internal */
  private _valueCompressor: ValueCompressor;
  /** @internal */
  private _marshalOptions: { valueMaxBytes: number };
  readonly maxResponseBytes: number;

  constructor(clientOptions: ClientOptions) {
    this._valueSerializer = new ValueSerializer(clientOptions);
    this._valueCompressor = new ValueCompressor(clientOptions);

    this._marshalOptions = {
      ...ValueMarshaller.DEFAULTS,
      ...(Object.hasOwn(clientOptions, "valueMaxBytes")
        ? { valueMaxBytes: clientOptions.valueMaxBytes as number }
        : {}),
    };
    this._marshalOptions.valueMaxBytes = Number(toI(this._marshalOptions.valueMaxBytes as unknown));
    this.maxResponseBytes = Number(
      kernelInteger(
        Object.hasOwn(clientOptions, "maxResponseBytes")
          ? clientOptions.maxResponseBytes
          : this.valueMaxBytes(),
      ),
    );
    if (!(this.maxResponseBytes > 0))
      throw new ArgumentError("max_response_bytes must be positive");
  }

  serializer(): ReturnType<ValueSerializer["serializer"]> {
    return this._valueSerializer.serializer();
  }

  compressor(): ReturnType<ValueCompressor["compressor"]> {
    return this._valueCompressor.compressor();
  }

  compressionMinSize(): number {
    return this._valueCompressor.compressionMinSize();
  }

  isCompressByDefault(): boolean {
    return this._valueCompressor.isCompressByDefault();
  }

  store(key: string, value: unknown, options: WriteOptions | null = null): [Bytes, number] {
    let bitflags = 0;
    [value, bitflags] = this._valueSerializer.store(value, options, bitflags);
    [value, bitflags] = this._valueCompressor.store(value as Bytes, options, bitflags);

    this.errorIfOverMaxValueBytes(key, value as Bytes);
    return [value as Bytes, bitflags];
  }

  retrieve(value: Bytes, flags: number): unknown {
    value = this._valueCompressor.retrieve(value, flags);
    return this._valueSerializer.retrieve(value, flags);
  }

  valueMaxBytes(): number {
    return this._marshalOptions.valueMaxBytes;
  }

  errorIfOverMaxValueBytes(key: string, value: Bytes): void {
    ValueMarshaller.errorIfOverMaxValueBytes(key, value, this.valueMaxBytes());
  }
}

Dalli.Protocol.ValueMarshaller = ValueMarshaller;
